import { RULES } from "../rules/rules";
import { BookingModel } from "../../modules/bookings/booking.model";
import { WorkerStatsModel } from "../slots/workerStats.model";
import { ensureWorkerStats } from "../slots/slots.service";
import { dispatchNotification } from "../notifications/outbox";
import { emitBookingUpdate } from "../../realtime/socket";
import { logger } from "../../shared/utils/logger";

export async function runDeadlineSweep(): Promise<void> {
  const now = new Date();
  const nowMs = now.getTime();

  // 1. Auto-expire stale PENDING bookings after pendingExpirySec
  const pendingCutoff = new Date(nowMs - RULES.request.pendingExpirySec * 1000);
  const stalePending = await BookingModel.find({
    status: "PENDING",
    createdAt: { $lte: pendingCutoff },
  }).limit(50);

  for (const b of stalePending) {
    const updated = await BookingModel.findOneAndUpdate(
      { _id: b._id, status: "PENDING" },
      {
        $set: {
          status: "CANCELLED",
          cancellationReason: "Request timed out — worker ne 3 min mein jawab nahi diya",
        },
        $inc: { version: 1 },
      },
      { new: true }
    );
    if (!updated) continue;

    emitBookingUpdate([updated.customerId.toString(), updated.workerUserId.toString()], {
      id: updated._id.toString(),
      status: updated.status,
      version: updated.version,
      updatedAt: updated.updatedAt.toISOString(),
    });

    await dispatchNotification({
      userId: updated.customerId,
      bookingId: updated._id,
      type: "REQUEST_EXPIRED",
      title: "Request Expire Ho Gayi",
      body: "Worker ne waqt par jawab nahi diya. Aap doosra worker book kar sakte hain.",
    });
  }

  // 2. Detect arrival late after commitment + lateGraceMin
  const activeEnRoute = await BookingModel.find({
    status: { $in: ["ACCEPTED", "ON_THE_WAY"] },
    lateFlaggedAt: { $exists: false },
    commitment: { $exists: true },
  }).limit(100);

  for (const b of activeEnRoute) {
    const baseMs = b.commitment?.scheduledForIso
      ? new Date(b.commitment.scheduledForIso).getTime()
      : (b.acceptedAt ? new Date(b.acceptedAt).getTime() : new Date(b.updatedAt).getTime()) +
        (b.commitment?.etaMinutes ?? 30) * 60000;

    if (Number.isNaN(baseMs)) continue;
    const graceEndsMs = baseMs + RULES.request.lateGraceMin * 60000;
    if (nowMs <= graceEndsMs) continue;

    const flagged = await BookingModel.findOneAndUpdate(
      { _id: b._id, status: { $in: ["ACCEPTED", "ON_THE_WAY"] }, lateFlaggedAt: { $exists: false } },
      { $set: { lateFlaggedAt: now },$inc: { version: 1 } },
      { new: true }
    );
    if (!flagged) continue;

    await ensureWorkerStats(flagged.workerUserId);
    const stats = await WorkerStatsModel.findOne({ workerUserId: flagged.workerUserId });
    if (stats) {
      stats.lateCount30d += 1;
      stats.reliability = Math.max(0, stats.reliability - RULES.trust.latePenalty);
      await stats.save();
    }

    emitBookingUpdate([flagged.customerId.toString(), flagged.workerUserId.toString()], {
      id: flagged._id.toString(),
      status: flagged.status,
      version: flagged.version,
      updatedAt: flagged.updatedAt.toISOString(),
    });

    await Promise.all([
      dispatchNotification({
        userId: flagged.workerUserId,
        bookingId: flagged._id,
        type: "WORKER_LATE",
        title: "Late Arrival Alert",
        body: "Aap committed arrival time se late ho chuke hain. Customer ko update dein.",
      }),
      dispatchNotification({
        userId: flagged.customerId,
        bookingId: flagged._id,
        type: "WORKER_LATE",
        title: "Worker Late Hai",
        body: "Worker committed time se late hai. Aap wait kar sakte hain ya booking cancel kar sakte hain.",
      }),
    ]);
  }

  // 3. Auto-escalate OPEN warranty claims ignored past workerRespondHours
  const warrantyCutoffMs = nowMs - RULES.warranty.workerRespondHours * 3600 * 1000;
  const openClaims = await BookingModel.find({
    status: "COMPLETED",
    "warrantyClaim.status": "OPEN",
    escalatedAt: { $exists: false },
  }).limit(50);

  for (const b of openClaims) {
    const claimedMs = b.warrantyClaim?.claimedAt ? new Date(b.warrantyClaim.claimedAt).getTime() : 0;
    if (!claimedMs || claimedMs > warrantyCutoffMs) continue;

    const escalated = await BookingModel.findOneAndUpdate(
      { _id: b._id, escalatedAt: { $exists: false } },
      { $set: { escalatedAt: now },$inc: { version: 1 } },
      { new: true }
    );
    if (!escalated) continue;

    await dispatchNotification({
      userId: escalated.customerId,
      bookingId: escalated._id,
      type: "WARRANTY_ESCALATED",
      title: "Warranty Claim Escalated",
      body: "Worker ne 24h mein warranty claim par jawab nahi diya — claim escalate ho gaya hai.",
    });
  }
}

let sweepTimer: NodeJS.Timeout | null = null;

export function startDeadlineSweep(intervalMs = 60_000): void {
  if (sweepTimer) return;
  sweepTimer = setInterval(() => {
    runDeadlineSweep().catch((err) => {
      logger.error({ err }, "deadline_sweep_error");
    });
  }, intervalMs);
  logger.info({ intervalMs }, "deadline_sweep_started");
}
