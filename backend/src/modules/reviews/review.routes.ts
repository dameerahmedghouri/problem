import { Router } from "express";
import { z } from "zod";
import mongoose from "mongoose";
import { ReviewModel } from "./review.model";
import { BookingModel } from "../bookings/booking.model";
import { WorkerProfileModel } from "../workers/worker.model";
import { requireAuth, requireRole } from "../../shared/middleware/auth.middleware";
import { asyncHandler } from "../../shared/middleware/asyncHandler";
import { AppError } from "../../shared/errors/AppError";

export const reviewRouter = Router();

const createReviewSchema = z.object({
  bookingId: z.string().min(1),
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().max(400).default(""),
});

// Submit review for a completed booking: POST /api/v1/reviews
reviewRouter.post(
  "/",
  requireAuth,
  requireRole("customer"),
  asyncHandler(async (req, res) => {
    const input = createReviewSchema.parse(req.body);
    if (!mongoose.isValidObjectId(input.bookingId)) {
      throw new AppError("Invalid bookingId", 400, "INVALID_ID");
    }

    const booking = await BookingModel.findById(input.bookingId);
    if (!booking) {
      throw new AppError("Booking not found", 404, "BOOKING_NOT_FOUND");
    }
    if (booking.customerId.toString() !== req.user!.id) {
      throw new AppError("You can only review your own booking", 403, "FORBIDDEN");
    }
    if (booking.status !== "COMPLETED") {
      throw new AppError("Reviews are allowed only after booking completion", 400, "NOT_COMPLETED");
    }
    if (booking.isReviewed) {
      throw new AppError("This booking has already been reviewed", 409, "ALREADY_REVIEWED");
    }

    const review = await ReviewModel.create({
      bookingId: booking._id,
      customerId: req.user!.id,
      workerProfileId: booking.workerProfileId,
      rating: input.rating,
      comment: input.comment,
    });

    booking.isReviewed = true;
    await booking.save();

    // Recalculate worker's ratingAvg and totalReviews
    const stats = await ReviewModel.aggregate([
      { $match: { workerProfileId: booking.workerProfileId } },
      { $group: { _id: "$workerProfileId", avg: { $avg: "$rating" }, count: { $sum: 1 } } },
    ]);

    if (stats.length > 0) {
      await WorkerProfileModel.findByIdAndUpdate(booking.workerProfileId, {
        $set: {
          ratingAvg: Math.round(stats[0].avg * 10) / 10,
          totalReviews: stats[0].count,
        },
      });
    }

    res.status(201).json({ success: true, data: { review } });
  })
);

// List reviews for a worker: GET /api/v1/reviews/worker/:workerProfileId
reviewRouter.get(
  "/worker/:workerProfileId",
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.workerProfileId)) {
      throw new AppError("Invalid workerProfileId", 400, "INVALID_ID");
    }

    const reviews = await ReviewModel.find({ workerProfileId: req.params.workerProfileId })
      .sort({ createdAt: -1 })
      .limit(30)
      .populate("customerId", "fullName");

    res.json({ success: true, data: { reviews } });
  })
);
