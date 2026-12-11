import type { Types } from "mongoose";
import { RULES } from "../rules/rules";
import { AppError } from "../../shared/errors/AppError";
import { WorkerStatsModel, type IWorkerStats } from "./workerStats.model";
import { BookingModel } from "../../modules/bookings/booking.model";

export async function ensureWorkerStats(workerUserId: Types.ObjectId | string): Promise<IWorkerStats> {
  const existing = await WorkerStatsModel.findOne({ workerUserId });
  if (existing) return existing;

  const activeCount = await BookingModel.countDocuments({
    workerUserId,
    status: { $in: ["ACCEPTED", "ON_THE_WAY", "IN_PROGRESS"] },
  });
  const completedCount = await BookingModel.countDocuments({
    workerUserId,
    status: "COMPLETED",
  });

  return WorkerStatsModel.findOneAndUpdate(
    { workerUserId },
    {
      $setOnInsert: {
        workerUserId,
        activeCount,
        completedCount,
        reliability: 100,
        lateCount30d: 0,
        ratingSum: 0,
        ratingCount: 0,
      },
    },
    { upsert: true, new: true }
  );
}

export function getMaxSlotsFromStats(stats: Pick<IWorkerStats, "completedCount" | "reliability" | "lateCount30d">): {
  tier: string;
  maxSlots: number;
} {
  let allowedTier: { tier: string; minCompleted: number; minReliability: number; max: number } = RULES.slots.tiers[0];
  for (const t of RULES.slots.tiers) {
    if (stats.completedCount >= t.minCompleted && stats.reliability >= t.minReliability) {
      allowedTier = t;
    }
  }

  let maxSlots: number = allowedTier.max;
  if (stats.lateCount30d >= RULES.slots.downgradeAtLateCount30d && maxSlots > 1) {
    maxSlots -= 1;
  }

  return { tier: allowedTier.tier, maxSlots };
}

export async function reserveWorkerSlotAtomically(workerUserId: Types.ObjectId | string): Promise<{
  tier: string;
  maxSlots: number;
}> {
  const currentStats = await ensureWorkerStats(workerUserId);
  const { tier, maxSlots } = getMaxSlotsFromStats(currentStats);

  const reserved = await WorkerStatsModel.findOneAndUpdate(
    { workerUserId, activeCount: { $lt: maxSlots } },
    { $inc: { activeCount: 1 } },
    { new: true }
  );

  if (!reserved) {
    throw new AppError(
      `Active job slot limit (${maxSlots}) full hai. Nayi job accept karne se pehle mojooda job complete karein.`,
      409,
      "SLOTS_FULL"
    );
  }

  return { tier, maxSlots };
}

export async function releaseWorkerSlot(
  workerUserId: Types.ObjectId | string,
  opts: { wasActive: boolean; completed?: boolean }
): Promise<void> {
  if (!opts.wasActive && !opts.completed) return;
  await ensureWorkerStats(workerUserId);

  const inc: Record<string, number> = {};
  if (opts.wasActive) inc.activeCount = -1;
  if (opts.completed) inc.completedCount = 1;

  const updated = await WorkerStatsModel.findOneAndUpdate(
    { workerUserId },
    { $inc: inc },
    { new: true }
  );

  if (updated && updated.activeCount < 0) {
    await WorkerStatsModel.updateOne({ workerUserId }, { $set: { activeCount: 0 } });
  }
}
