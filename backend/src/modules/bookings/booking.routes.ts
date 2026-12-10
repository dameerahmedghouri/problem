import { Router } from "express";
import { z } from "zod";
import mongoose from "mongoose";
import { BookingModel, BookingStatus } from "./booking.model";
import { BookingMessageModel } from "./bookingMessage.model";
import { WorkerProfileModel } from "../workers/worker.model";
import { UserModel } from "../auth/user.model";
import { requireAuth, requireRole } from "../../shared/middleware/auth.middleware";
import { asyncHandler } from "../../shared/middleware/asyncHandler";
import { AppError } from "../../shared/errors/AppError";
import { emitBookingUpdate, emitBookingMessage, emitBookingLocation } from "../../realtime/socket";

export const bookingRouter = Router();

const createBookingSchema = z.object({
  workerProfileId: z.string().min(1),
  description: z.string().trim().min(5).max(500),
  addressText: z.string().trim().min(4).max(250),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  serviceMode: z.enum(["AT_HOME", "AT_SHOP"]).optional(),
});

// 1. Customer creates booking: POST /api/v1/bookings
bookingRouter.post(
  "/",
  requireAuth,
  requireRole("customer"),
  asyncHandler(async (req, res) => {
    const input = createBookingSchema.parse(req.body);
    if (!mongoose.isValidObjectId(input.workerProfileId)) {
      throw new AppError("Invalid workerProfileId", 400, "INVALID_ID");
    }

    const workerProfile = await WorkerProfileModel.findById(input.workerProfileId);
    if (!workerProfile || !workerProfile.isOnboardingComplete) {
      throw new AppError("Worker not found", 404, "WORKER_NOT_FOUND");
    }
    if (!workerProfile.isAvailable) {
      throw new AppError("Worker is currently offline", 400, "WORKER_OFFLINE");
    }
    if (workerProfile.userId.toString() === req.user!.id) {
      throw new AppError("You cannot book yourself", 400, "SELF_BOOKING");
    }

    const selectedMode = input.serviceMode ?? "AT_HOME";
    const allowedModes = workerProfile.serviceModes && workerProfile.serviceModes.length > 0
      ? workerProfile.serviceModes
      : ["AT_HOME", "AT_SHOP"];
    if (!allowedModes.includes(selectedMode)) {
      throw new AppError(`Worker does not support ${selectedMode} mode`, 400, "INVALID_SERVICE_MODE");
    }
    const effectiveVisitFee = selectedMode === "AT_SHOP" ? 0 : workerProfile.visitFeePkr;
    const effectiveAddress = selectedMode === "AT_SHOP" && workerProfile.shopAddress
      ? `[Shop] ${workerProfile.shopAddress}`
      : input.addressText;

    const booking = await BookingModel.create({
      customerId: req.user!.id,
      workerProfileId: workerProfile._id,
      workerUserId: workerProfile.userId,
      category: workerProfile.category,
      description: input.description,
      addressText: effectiveAddress,
      customerLocation: { type: "Point", coordinates: [input.lng, input.lat] },
      serviceMode: selectedMode,
      quotedVisitFeePkr: effectiveVisitFee,
      status: "PENDING",
      version: 1,
    });

    emitBookingUpdate([booking.customerId.toString(), booking.workerUserId.toString()], {
      id: booking._id.toString(),
      status: booking.status,
      version: booking.version,
      updatedAt: booking.updatedAt.toISOString(),
    });

    res.status(201).json({ success: true, data: { booking } });
  })
);

// 2. List my bookings (Customer or Worker): GET /api/v1/bookings
bookingRouter.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const filter =
      req.user!.role === "customer"
        ? { customerId: req.user!.id }
        : { workerUserId: req.user!.id };

    const bookings = await BookingModel.find(filter)
      .populate("customerId", "fullName avatarUrl")
      .populate("workerUserId", "fullName avatarUrl")
      .sort({ updatedAt: -1 })
      .limit(50);
    if (req.user && req.user.role === "worker") {
      const [activeSlotCount, completedJobsCount] = await Promise.all([
        BookingModel.countDocuments({
          workerUserId: req.user.id,
          status: { $in: ["ACCEPTED", "ON_THE_WAY", "IN_PROGRESS"] },
        }),
        BookingModel.countDocuments({
          workerUserId: req.user.id,
          status: "COMPLETED",
        }),
      ]);

      const tier =
        completedJobsCount >= 20 ? "SENIOR" : completedJobsCount >= 5 ? "STANDARD" : "NEW";
      const maxSlots = tier === "SENIOR" ? 5 : tier === "STANDARD" ? 3 : 2;

      res.json({
        success: true,
        data: {
          bookings,
          activeSlotCount,
          completedJobsCount,
          maxSlots,
          tier,
        },
      });
      return;
    }

    res.json({ success: true, data: { bookings } });
  })
);

// 3. Get single booking detail with role-gated contact info: GET /api/v1/bookings/:id
bookingRouter.get(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new AppError("Invalid booking ID", 400, "INVALID_ID");
    }

    const booking = await BookingModel.findById(req.params.id);
    if (!booking) {
      throw new AppError("Booking not found", 404, "BOOKING_NOT_FOUND");
    }

    const uid = req.user!.id;
    const isParty =
      booking.customerId.toString() === uid || booking.workerUserId.toString() === uid;
    if (!isParty) {
      throw new AppError("Access denied", 403, "FORBIDDEN");
    }

    const [customer, workerUser, workerProfile] = await Promise.all([
      UserModel.findById(booking.customerId).select("fullName phoneNumber avatarUrl"),
      UserModel.findById(booking.workerUserId).select("fullName phoneNumber avatarUrl"),
      WorkerProfileModel.findById(booking.workerProfileId).select("location areaName"),
    ]);

    // Reveal direct phone numbers only once job is ACCEPTED or IN_PROGRESS
    const canSeePhone = booking.status === "ACCEPTED" || booking.status === "IN_PROGRESS";

    res.json({
      success: true,
      data: {
        booking,
        customer: customer
          ? {
              id: customer._id.toString(),
              fullName: customer.fullName,
              avatarUrl: customer.avatarUrl || "",
              phoneNumber: canSeePhone ? customer.phoneNumber : null,
            }
          : null,
        worker: workerUser
          ? {
              id: workerUser._id.toString(),
              fullName: workerUser.fullName,
              avatarUrl: workerUser.avatarUrl || "",
              phoneNumber: canSeePhone ? workerUser.phoneNumber : null,
              areaName: workerProfile?.areaName || "",
              location: canSeePhone && workerProfile?.location ? workerProfile.location : null,
            }
          : null,
      },
    });
  })
);

const commitmentSchema = z.object({
  mode: z.enum(["ASAP_ETA", "LATER_TIME"]),
  etaMinutes: z.coerce.number().int().min(1).max(1440).optional(),
  scheduledForIso: z.string().trim().min(4).max(80),
  label: z.string().trim().min(2).max(160),
});

const statusActionSchema = z.object({
  action: z.enum(["accept", "on_the_way", "start", "complete", "cancel"]),
  cancellationReason: z.string().trim().max(250).optional(),
  noShowReported: z.boolean().optional(),
  commitment: commitmentSchema.optional(),
});

// 4. Transition booking state: PATCH /api/v1/bookings/:id/status
bookingRouter.patch(
  "/:id/status",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new AppError("Invalid booking ID", 400, "INVALID_ID");
    }

    const { action, cancellationReason, noShowReported, commitment } = statusActionSchema.parse(req.body);
    const booking = await BookingModel.findById(req.params.id);
    if (!booking) {
      throw new AppError("Booking not found", 404, "BOOKING_NOT_FOUND");
    }

    const uid = req.user!.id;
    const isCustomer = booking.customerId.toString() === uid;
    const isWorker = booking.workerUserId.toString() === uid;
    if (!isCustomer && !isWorker) {
      throw new AppError("Access denied", 403, "FORBIDDEN");
    }

    let nextStatus: BookingStatus;

    if (action === "accept") {
      if (!isWorker || booking.status !== "PENDING") {
        throw new AppError("Only the assigned worker can accept a PENDING booking", 400, "INVALID_TRANSITION");
      }
      nextStatus = "ACCEPTED";
      if (commitment) booking.commitment = commitment;
    } else if (action === "on_the_way") {
      if (!isWorker || (booking.status !== "ACCEPTED" && booking.status !== "ON_THE_WAY")) {
        throw new AppError("Only an ACCEPTED booking can transition to ON_THE_WAY", 400, "INVALID_TRANSITION");
      }
      // Ensure multi-slot worker has at most one active ON_THE_WAY job at a time
      await BookingModel.updateMany(
        {
          workerUserId: booking.workerUserId,
          _id: { $ne: booking._id },
          status: "ON_THE_WAY",
        },
        { $set: { status: "ACCEPTED" }, $inc: { version: 1 } }
      );
      nextStatus = "ON_THE_WAY";
    } else if (action === "start") {
      if (!isWorker || (booking.status !== "ACCEPTED" && booking.status !== "ON_THE_WAY")) {
        throw new AppError("Only an ACCEPTED or ON_THE_WAY booking can be started", 400, "INVALID_TRANSITION");
      }
      nextStatus = "IN_PROGRESS";
    } else if (action === "complete") {
      if (!isWorker || booking.status !== "IN_PROGRESS") {
        throw new AppError("Only an IN_PROGRESS booking can be completed", 400, "INVALID_TRANSITION");
      }
      nextStatus = "COMPLETED";
    } else {
      // cancel
      if (booking.status === "COMPLETED" || booking.status === "CANCELLED") {
        throw new AppError("Completed or cancelled bookings cannot be cancelled", 400, "INVALID_TRANSITION");
      }
      if (isCustomer && booking.status === "IN_PROGRESS") {
        throw new AppError("Cannot cancel a job already in progress", 400, "INVALID_TRANSITION");
      }
      nextStatus = "CANCELLED";
      booking.cancelledBy = isCustomer ? "customer" : "worker";
      if (cancellationReason) booking.cancellationReason = cancellationReason;
      if (isCustomer && noShowReported) {
        booking.noShowReported = true;
        if (!cancellationReason) {
          booking.cancellationReason = "Worker no-show after committed arrival window";
        }
      }
    }

    booking.status = nextStatus;
    booking.version += 1;
    await booking.save();

    emitBookingUpdate([booking.customerId.toString(), booking.workerUserId.toString()], {
      id: booking._id.toString(),
      status: booking.status,
      version: booking.version,
      updatedAt: booking.updatedAt.toISOString(),
    });

    res.json({ success: true, data: { booking } });
  })
);

const sendMessageSchema = z.object({
  text: z.string().trim().min(1).max(600),
});

// 5. Get chat messages for a booking: GET /api/v1/bookings/:id/messages
bookingRouter.get(
  "/:id/messages",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new AppError("Invalid booking ID", 400, "INVALID_ID");
    }
    const booking = await BookingModel.findById(req.params.id);
    if (!booking) {
      throw new AppError("Booking not found", 404, "BOOKING_NOT_FOUND");
    }
    const uid = req.user!.id;
    if (booking.customerId.toString() !== uid && booking.workerUserId.toString() !== uid) {
      throw new AppError("Access denied", 403, "FORBIDDEN");
    }
    const messages = await BookingMessageModel.find({ bookingId: booking._id })
      .sort({ createdAt: 1 })
      .limit(100);
    res.json({ success: true, data: { messages } });
  })
);

// 6. Send chat message for an active booking: POST /api/v1/bookings/:id/messages
bookingRouter.post(
  "/:id/messages",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new AppError("Invalid booking ID", 400, "INVALID_ID");
    }
    const { text } = sendMessageSchema.parse(req.body);
    const booking = await BookingModel.findById(req.params.id);
    if (!booking) {
      throw new AppError("Booking not found", 404, "BOOKING_NOT_FOUND");
    }
    const uid = req.user!.id;
    const isCustomer = booking.customerId.toString() === uid;
    const isWorker = booking.workerUserId.toString() === uid;
    if (!isCustomer && !isWorker) {
      throw new AppError("Access denied", 403, "FORBIDDEN");
    }
    if (booking.status !== "ACCEPTED" && booking.status !== "IN_PROGRESS") {
      throw new AppError("Chat sirf active booking (ACCEPTED / IN_PROGRESS) mein available hai", 400, "CHAT_CLOSED");
    }
    const msg = await BookingMessageModel.create({
      bookingId: booking._id,
      senderId: uid,
      senderRole: isCustomer ? "customer" : "worker",
      text,
    });
    emitBookingMessage([booking.customerId.toString(), booking.workerUserId.toString()], {
      id: msg._id.toString(),
      bookingId: booking._id.toString(),
      senderId: uid,
      senderRole: msg.senderRole,
      text: msg.text,
      createdAt: msg.createdAt.toISOString(),
    });
    res.status(201).json({ success: true, data: { message: msg } });
  })
);

const liveLocationSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});

// 7. Broadcast live worker GPS only for the single active ON_THE_WAY booking
bookingRouter.post(
  "/:id/live-location",
  requireAuth,
  requireRole("worker"),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new AppError("Invalid booking ID", 400, "INVALID_ID");
    }
    const { lat, lng } = liveLocationSchema.parse(req.body);
    const booking = await BookingModel.findById(req.params.id);
    if (!booking) {
      throw new AppError("Booking not found", 404, "BOOKING_NOT_FOUND");
    }
    if (booking.workerUserId.toString() !== req.user!.id) {
      throw new AppError("Access denied", 403, "FORBIDDEN");
    }
    if (booking.status !== "ON_THE_WAY") {
      throw new AppError(
        "Live GPS sirf active ON_THE_WAY job ke liye bheja ja sakta hai",
        409,
        "NOT_EN_ROUTE"
      );
    }
    const updatedAt = new Date().toISOString();
    booking.liveWorkerLocation = { lat, lng, updatedAt };
    await booking.save();
    emitBookingLocation([booking.customerId.toString(), booking.workerUserId.toString()], {
      bookingId: booking._id.toString(),
      lat,
      lng,
      updatedAt,
    });
    res.json({ success: true, data: { liveWorkerLocation: booking.liveWorkerLocation } });
  })
);

const warrantyActionSchema = z.object({
  action: z.enum(["claim", "resolve", "refuse"]),
  reason: z.string().trim().min(3).max(300).optional(),
});

// 8. Persistent Warranty Claim / Resolve / Refuse: POST /api/v1/bookings/:id/warranty
bookingRouter.post(
  "/:id/warranty",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new AppError("Invalid booking ID", 400, "INVALID_ID");
    }
    const { action, reason } = warrantyActionSchema.parse(req.body);
    const booking = await BookingModel.findById(req.params.id);
    if (!booking) {
      throw new AppError("Booking not found", 404, "BOOKING_NOT_FOUND");
    }
    if (booking.status !== "COMPLETED") {
      throw new AppError("Warranty sirf COMPLETED job par apply hoti hai", 400, "INVALID_STATE");
    }

    const uid = req.user!.id;
    const isCustomer = booking.customerId.toString() === uid;
    const isWorker = booking.workerUserId.toString() === uid;
    if (!isCustomer && !isWorker) {
      throw new AppError("Access denied", 403, "FORBIDDEN");
    }

    const hours = booking.warrantyHours ?? 24;
    const expiresAtMs = new Date(booking.updatedAt).getTime() + hours * 3600 * 1000;

    if (action === "claim") {
      if (!isCustomer) {
        throw new AppError("Sirf customer warranty claim file kar sakta hai", 403, "FORBIDDEN");
      }
      if (Date.now() > expiresAtMs) {
        throw new AppError("Warranty window khatam ho chuki hai", 400, "WARRANTY_EXPIRED");
      }
      booking.warrantyClaim = {
        status: "OPEN",
        reason: reason || "Issue reported within warranty period",
        claimedAt: new Date().toISOString(),
      };
    } else if (action === "resolve") {
      if (!isWorker) {
        throw new AppError("Sirf worker warranty claim resolve kar sakta hai", 403, "FORBIDDEN");
      }
      booking.warrantyClaim = {
        ...(booking.warrantyClaim || { status: "OPEN" }),
        status: "RESOLVED",
        resolvedAt: new Date().toISOString(),
      };
    } else {
      if (!isWorker) {
        throw new AppError("Sirf worker warranty claim refuse kar sakta hai", 403, "FORBIDDEN");
      }
      if (!reason || reason.trim().length < 3) {
        throw new AppError("Warranty refuse karne ki wajah likhna zaroori hai", 400, "REASON_REQUIRED");
      }
      booking.warrantyClaim = {
        ...(booking.warrantyClaim || { status: "OPEN" }),
        status: "REFUSED",
        refusalReason: reason.trim(),
        resolvedAt: new Date().toISOString(),
      };
    }

    booking.version += 1;
    await booking.save();

    emitBookingUpdate([booking.customerId.toString(), booking.workerUserId.toString()], {
      id: booking._id.toString(),
      status: booking.status,
      version: booking.version,
      updatedAt: booking.updatedAt.toISOString(),
    });

    res.json({ success: true, data: { booking } });
  })
);
