import mongoose, { Schema, Document, Types } from "mongoose";

export const ALLOWED_CATEGORIES = [
  "plumber",
  "electrician",
  "ac_technician",
  "carpenter",
  "painter",
  "appliance_repair",
] as const;

export type ServiceCategorySlug = (typeof ALLOWED_CATEGORIES)[number];

export interface IWorkerProfile extends Document {
  userId: Types.ObjectId;
  category: ServiceCategorySlug;
  experienceYears: number;
  bio: string;
  visitFeePkr: number;
  serviceModes?: ("AT_HOME" | "AT_SHOP")[];
  shopAddress?: string;
  hourlyRatePkr: number;
  serviceRadiusKm: 1 | 3 | 5 | 10;
  isAvailable: boolean;
  isOnboardingComplete: boolean;
  verificationDocUrl?: string;
  verificationStatus?: "unsubmitted" | "pending" | "verified" | "rejected";
  isIdVerified?: boolean;
  portfolioMedia?: { url: string; type: "image" | "video"; caption?: string }[];
  ratingAvg: number;
  totalReviews: number;
  location: {
    type: "Point";
    coordinates: [number, number]; // [lng, lat] — MongoDB GeoJSON order
  };
  areaName: string;
  createdAt: Date;
  updatedAt: Date;
}

const workerProfileSchema = new Schema<IWorkerProfile>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true, index: true },
    category: { type: String, enum: ALLOWED_CATEGORIES, required: true, index: true },
    experienceYears: { type: Number, required: true, min: 0, max: 50 },
    bio: { type: String, default: "", maxlength: 400, trim: true },
    visitFeePkr: { type: Number, required: true, min: 100, max: 50000 },
    serviceModes: { type: [String], enum: ["AT_HOME", "AT_SHOP"], default: ["AT_HOME", "AT_SHOP"] },
    shopAddress: { type: String, default: "", trim: true, maxlength: 250 },
    hourlyRatePkr: { type: Number, required: true, min: 100, max: 50000 },
    serviceRadiusKm: { type: Number, enum: [1, 3, 5, 10], default: 5 },
    isAvailable: { type: Boolean, default: true, index: true },
    isOnboardingComplete: { type: Boolean, default: false },
    verificationDocUrl: { type: String, default: "" },
    verificationStatus: {
      type: String,
      enum: ["unsubmitted", "pending", "verified", "rejected"],
      default: "unsubmitted",
    },
    isIdVerified: { type: Boolean, default: false },
    portfolioMedia: {
      type: [
        {
          url: { type: String, required: true },
          type: { type: String, enum: ["image", "video"], default: "image" },
          caption: { type: String, default: "" },
        },
      ],
      default: [],
    },
    ratingAvg: { type: Number, default: 0, min: 0, max: 5 },
    totalReviews: { type: Number, default: 0, min: 0 },
    location: {
      type: { type: String, enum: ["Point"], default: "Point", required: true },
      coordinates: { type: [Number], required: true }, // [lng, lat]
    },
    areaName: { type: String, default: "Nawabshah", trim: true, maxlength: 100 },
  },
  { timestamps: true }
);

workerProfileSchema.index({ location: "2dsphere" });

export const WorkerProfileModel = mongoose.model<IWorkerProfile>("WorkerProfile", workerProfileSchema);
