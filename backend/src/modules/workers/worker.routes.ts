import { Router } from "express";
import { z } from "zod";
import mongoose from "mongoose";
import { WorkerProfileModel, ALLOWED_CATEGORIES } from "./worker.model";
import { UserModel } from "../auth/user.model";
import { requireAuth, requireRole } from "../../shared/middleware/auth.middleware";
import { asyncHandler } from "../../shared/middleware/asyncHandler";
import { AppError } from "../../shared/errors/AppError";

export const workerRouter = Router();

// Default Nawabshah center coordinates
const NAWABSHAH_LAT = 26.2442;
const NAWABSHAH_LNG = 68.41;

// Round coordinates (~1.1 km precision) for public privacy until booking is accepted
function roundCoord(val: number): number {
  return Math.round(val * 100) / 100;
}

const nearbyQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90).default(NAWABSHAH_LAT),
  lng: z.coerce.number().min(-180).max(180).default(NAWABSHAH_LNG),
  radiusKm: z.coerce
    .number()
    .refine((v) => [1, 3, 5, 10].includes(v), "radiusKm must be 1, 3, 5, or 10")
    .default(5),
  category: z.enum(ALLOWED_CATEGORIES).optional(),
});

// 1. Customer geo-discovery: GET /api/v1/workers/nearby
workerRouter.get(
  "/nearby",
  asyncHandler(async (req, res) => {
    const query = nearbyQuerySchema.parse(req.query);
    const maxDistanceMeters = query.radiusKm * 1000;

    const matchStage: Record<string, unknown> = {
      isAvailable: true,
      isOnboardingComplete: true,
    };
    if (query.category) {
      matchStage.category = query.category;
    }

    const results = await WorkerProfileModel.aggregate([
      {
        $geoNear: {
          near: { type: "Point", coordinates: [query.lng, query.lat] },
          distanceField: "distanceMeters",
          maxDistance: maxDistanceMeters,
          spherical: true,
          query: matchStage,
        },
      },
      { $limit: 50 },
      {
        $lookup: {
          from: "users",
          localField: "userId",
          foreignField: "_id",
          as: "user",
        },
      },
      { $unwind: "$user" },
    ]);

    const workers = results.map((w) => ({
      id: w._id.toString(),
      userId: w.userId.toString(),
      fullName: w.user.fullName,
      avatarUrl: w.user.avatarUrl || "",
      isIdVerified: Boolean(w.isIdVerified),
      portfolioMedia: w.portfolioMedia || [],
      isPhoneVerified: Boolean(w.user.isPhoneVerified),
      category: w.category,
      experienceYears: w.experienceYears,
      bio: w.bio,
      visitFeePkr: w.visitFeePkr,
      serviceModes: w.serviceModes ?? ["AT_HOME", "AT_SHOP"],
      shopAddress: w.shopAddress || w.areaName || "",
      hourlyRatePkr: w.hourlyRatePkr,
      serviceRadiusKm: w.serviceRadiusKm,
      ratingAvg: w.ratingAvg,
      totalReviews: w.totalReviews,
      areaName: w.areaName,
      distanceKm: Math.round((w.distanceMeters / 1000) * 10) / 10,
      // Privacy-protected approximate location for map pins
      approxLocation: {
        lat: roundCoord(w.location.coordinates[1]),
        lng: roundCoord(w.location.coordinates[0]),
      },
    }));

    res.json({ success: true, data: { count: workers.length, workers } });
  })
);

// 2. Worker's own profile: GET /api/v1/workers/me/profile
workerRouter.get(
  "/me/profile",
  requireAuth,
  requireRole("worker"),
  asyncHandler(async (req, res) => {
    const profile = await WorkerProfileModel.findOne({ userId: req.user!.id });
    res.json({ success: true, data: { profile } });
  })
);

const upsertProfileSchema = z.object({
  category: z.enum(ALLOWED_CATEGORIES),
  experienceYears: z.coerce.number().int().min(0).max(50),
  bio: z.string().trim().max(400).default(""),
  visitFeePkr: z.coerce.number().min(100).max(50000),
  serviceModes: z.array(z.enum(["AT_HOME", "AT_SHOP"])).min(1).optional(),
  shopAddress: z.string().trim().max(250).optional(),
  hourlyRatePkr: z.coerce.number().min(100).max(50000),
  serviceRadiusKm: z.coerce
    .number()
    .refine((v): v is 1 | 3 | 5 | 10 => [1, 3, 5, 10].includes(v), "Invalid radius")
    .default(5),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  areaName: z.string().trim().min(2).max(100).default("Nawabshah"),
});

// 3. Save/update 3-step onboarding profile: PUT /api/v1/workers/me/profile
workerRouter.put(
  "/me/profile",
  requireAuth,
  requireRole("worker"),
  asyncHandler(async (req, res) => {
    const input = upsertProfileSchema.parse(req.body);

    const profile = await WorkerProfileModel.findOneAndUpdate(
      { userId: req.user!.id },
      {
        $set: {
          category: input.category,
          experienceYears: input.experienceYears,
          bio: input.bio,
          visitFeePkr: input.visitFeePkr,
          ...(input.serviceModes ? { serviceModes: input.serviceModes } : {}),
          ...(input.shopAddress !== undefined ? { shopAddress: input.shopAddress } : {}),
          hourlyRatePkr: input.hourlyRatePkr,
          serviceRadiusKm: input.serviceRadiusKm,
          areaName: input.areaName,
          location: { type: "Point", coordinates: [input.lng, input.lat] },
          isOnboardingComplete: true,
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );

    res.json({ success: true, data: { profile } });
  })
);

// 4. Toggle worker online/offline status: PATCH /api/v1/workers/me/availability
workerRouter.patch(
  "/me/availability",
  requireAuth,
  requireRole("worker"),
  asyncHandler(async (req, res) => {
    const { isAvailable } = z.object({ isAvailable: z.boolean() }).parse(req.body);
    const profile = await WorkerProfileModel.findOneAndUpdate(
      { userId: req.user!.id },
      { $set: { isAvailable } },
      { new: true }
    );
    if (!profile) {
      throw new AppError("Complete your worker profile first", 400, "PROFILE_INCOMPLETE");
    }
    res.json({ success: true, data: { isAvailable: profile.isAvailable } });
  })
);

// 5. Public worker detail: GET /api/v1/workers/:id
workerRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new AppError("Invalid worker ID", 400, "INVALID_ID");
    }

    const profile = await WorkerProfileModel.findById(req.params.id);
    if (!profile) {
      throw new AppError("Worker not found", 404, "WORKER_NOT_FOUND");
    }

    const user = await UserModel.findById(profile.userId).select("fullName isPhoneVerified avatarUrl");
    res.json({
      success: true,
      data: {
        worker: {
          id: profile._id.toString(),
          userId: profile.userId.toString(),
          fullName: user?.fullName ?? "Korelo Worker",
          avatarUrl: user?.avatarUrl ?? "",
          isIdVerified: Boolean(profile.isIdVerified),
          portfolioMedia: profile.portfolioMedia ?? [],
          isPhoneVerified: Boolean(user?.isPhoneVerified),
          category: profile.category,
          experienceYears: profile.experienceYears,
          bio: profile.bio,
          visitFeePkr: profile.visitFeePkr,
          serviceModes: profile.serviceModes ?? ["AT_HOME", "AT_SHOP"],
          shopAddress: profile.shopAddress || profile.areaName || "",
          hourlyRatePkr: profile.hourlyRatePkr,
          serviceRadiusKm: profile.serviceRadiusKm,
          isAvailable: profile.isAvailable,
          ratingAvg: profile.ratingAvg,
          totalReviews: profile.totalReviews,
          areaName: profile.areaName,
          approxLocation: {
            lat: roundCoord(profile.location.coordinates[1]),
            lng: roundCoord(profile.location.coordinates[0]),
          },
        },
      },
    });
  })
);
