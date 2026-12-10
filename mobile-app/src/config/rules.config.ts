export const APP_RULES = {
  // Concurrent active job slots based on worker tier
  slots: {
    newWorkerMax: 2,        // 0-9 completed jobs
    standardWorkerMax: 3,   // 10-49 completed jobs
    seniorWorkerMax: 4,     // 50+ completed jobs
  },

  // Request response & ETA / scheduled time rules
  request: {
    instantTimeoutSec: 180,         // 3 min to accept/decline instant request
    etaOptionsMin: [15, 30, 45, 60],
    lateGraceMin: 10,               // 10 min buffer after ETA / scheduled time
    preScheduledCheckMin: 30,       // Remind worker 30 min before scheduled/later time
    maxTimeShiftsPerBooking: 2,     // Limit how often worker shifts committed time
  },

  // Customer cancellation & no-show discipline (no cash fine)
  customerCancel: {
    freeGraceSec: 120,              // 2 min grace after accept
    dailyLimitAfterAccept: 3,       // Max 3 cancels/day after accept
    cooldownMin: 30,                // Cooldown after hitting limit
    noShowWaitMin: 15,              // Worker wait at location before no-show
  },

  // Worker cancellation & reliability impact
  workerCancel: {
    freeGraceSec: 120,              // 2 min grace after accept
    latePenaltyScoreDrop: 5,        // Reliability impact on late / drop
    autoDowngradeLateCount: 3,      // 3 late/drop events -> slot limit drops temporarily
  },

  // Warranty options & expiry
  warranty: {
    optionsHours: [0, 24, 48, 72, 168], // 0 = No Warranty (mutual), 24h, 48h, 72h, 7 days
    revisitResponseHours: 24,
    maxClaimsPerBooking: 2,
  },
} as const;

export type ServiceMode = "AT_SHOP" | "HOME_VISIT" | "BOTH";

export type WorkerTier = "NEW" | "STANDARD" | "SENIOR";

export function getWorkerMaxSlots(
  completedJobs: number,
  reliabilityScore: number = 100,
  recentLateCount: number = 0
): { tier: WorkerTier; maxSlots: number } {
  if (recentLateCount >= APP_RULES.workerCancel.autoDowngradeLateCount) {
    return { tier: "NEW", maxSlots: APP_RULES.slots.newWorkerMax };
  }
  if (completedJobs >= 50 && reliabilityScore >= 90) {
    return { tier: "SENIOR", maxSlots: APP_RULES.slots.seniorWorkerMax };
  }
  if (completedJobs >= 10 && reliabilityScore >= 80) {
    return { tier: "STANDARD", maxSlots: APP_RULES.slots.standardWorkerMax };
  }
  return { tier: "NEW", maxSlots: APP_RULES.slots.newWorkerMax };
}
