import mongoose, { Schema, type Document, type Types } from "mongoose";

export interface IWorkerStats extends Document {
  workerUserId: Types.ObjectId;
  activeCount: number;
  completedCount: number;
  reliability: number;
  lateCount30d: number;
  ratingSum: number;
  ratingCount: number;
  updatedAt: Date;
}

const workerStatsSchema = new Schema<IWorkerStats>(
  {
    workerUserId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true, index: true },
    activeCount: { type: Number, default: 0, min: 0 },
    completedCount: { type: Number, default: 0, min: 0 },
    reliability: { type: Number, default: 100, min: 0, max: 100 },
    lateCount30d: { type: Number, default: 0, min: 0 },
    ratingSum: { type: Number, default: 0, min: 0 },
    ratingCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

export const WorkerStatsModel = mongoose.model<IWorkerStats>("WorkerStats", workerStatsSchema);
