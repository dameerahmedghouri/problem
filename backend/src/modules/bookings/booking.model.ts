import mongoose, { Schema, Document, Types } from "mongoose";

export const BOOKING_STATUSES = [
  "PENDING",
  "ACCEPTED",
  "ON_THE_WAY",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export interface IDispatchCommitment {
  mode: "ASAP_ETA" | "LATER_TIME";
  etaMinutes?: number;
  scheduledForIso: string;
  label: string;
}

export interface IBooking extends Document {
  customerId: Types.ObjectId;
  workerProfileId: Types.ObjectId;
  workerUserId: Types.ObjectId;
  category: string;
  description: string;
  addressText: string;
  customerLocation: {
    type: "Point";
    coordinates: [number, number]; // [lng, lat]
  };
  serviceMode?: "AT_HOME" | "AT_SHOP";
  quotedVisitFeePkr: number;
  commitment?: IDispatchCommitment;
  liveWorkerLocation?: {
    lat: number;
    lng: number;
    updatedAt: string;
  };
  status: BookingStatus;
  cancellationReason?: string;
  cancelledBy?: "customer" | "worker";
  noShowReported?: boolean;
  warrantyHours?: number;
  warrantyClaim?: {
    status: "NONE" | "OPEN" | "RESOLVED" | "REFUSED";
    reason?: string;
    refusalReason?: string;
    claimedAt?: string;
    resolvedAt?: string;
  };
  isReviewed: boolean;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const bookingSchema = new Schema<IBooking>(
  {
    customerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    workerProfileId: { type: Schema.Types.ObjectId, ref: "WorkerProfile", required: true, index: true },
    workerUserId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    category: { type: String, required: true },
    description: { type: String, required: true, trim: true, minlength: 5, maxlength: 500 },
    addressText: { type: String, required: true, trim: true, minlength: 4, maxlength: 250 },
    customerLocation: {
      type: { type: String, enum: ["Point"], default: "Point", required: true },
      coordinates: { type: [Number], required: true },
    },
    serviceMode: { type: String, enum: ["AT_HOME", "AT_SHOP"], default: "AT_HOME" },
    quotedVisitFeePkr: { type: Number, required: true, min: 0 },
    commitment: {
      mode: { type: String, enum: ["ASAP_ETA", "LATER_TIME"] },
      etaMinutes: { type: Number, min: 1, max: 1440 },
      scheduledForIso: { type: String, trim: true },
      label: { type: String, trim: true, maxlength: 160 },
    },
    liveWorkerLocation: {
      lat: { type: Number },
      lng: { type: Number },
      updatedAt: { type: String },
    },
    status: { type: String, enum: BOOKING_STATUSES, default: "PENDING", index: true },
    cancellationReason: { type: String, trim: true, maxlength: 250 },
    cancelledBy: { type: String, enum: ["customer", "worker"] },
    noShowReported: { type: Boolean, default: false },
    warrantyHours: { type: Number, default: 24, min: 0, max: 720 },
    warrantyClaim: {
      status: { type: String, enum: ["NONE", "OPEN", "RESOLVED", "REFUSED"], default: "NONE" },
      reason: { type: String, trim: true, maxlength: 300 },
      refusalReason: { type: String, trim: true, maxlength: 300 },
      claimedAt: { type: String },
      resolvedAt: { type: String },
    },
    isReviewed: { type: Boolean, default: false },
    version: { type: Number, default: 1 },
  },
  { timestamps: true }
);

export const BookingModel = mongoose.model<IBooking>("Booking", bookingSchema);
