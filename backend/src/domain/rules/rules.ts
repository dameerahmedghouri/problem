export const RULES = {
  version: 3,
  slots: {
    tiers: [
      { tier: "NEW", minCompleted: 0, minReliability: 0, max: 2 },
      { tier: "STANDARD", minCompleted: 10, minReliability: 80, max: 3 },
      { tier: "SENIOR", minCompleted: 50, minReliability: 90, max: 4 },
    ],
    downgradeAtLateCount30d: 3,
  },
  request: {
    pendingExpirySec: 180,
    etaOptionsMin: [15, 30, 45, 60],
    laterMinMin: 15,
    laterMaxMin: 1440,
    lateGraceMin: 10,
    noShowWaitMin: 15,
    maxTimeShifts: 2,
  },
  warranty: {
    options: [0, 24, 48, 72, 168],
    defaultHours: 24,
    claimCap: 2,
    workerRespondHours: 24,
    returnGraceMin: 15,
    customerWaitExtensionMin: 15,
    autoConfirmHours: 24,
  },
  pricing: {
    visitFee: {
      default: [100, 5000] as [number, number],
      byCategory: {
        ac_technician: [300, 8000] as [number, number],
      } as Record<string, [number, number]>,
    },
  },
  trust: {
    latePenalty: 5,
    cancelAfterAcceptPenalty: 10,
    ratingPriorMean: 4.3,
    ratingPriorWeight: 5,
  },
} as const;

export function getWarrantyExpiryDate(completedAt: Date, warrantyHours: number): Date {
  return new Date(completedAt.getTime() + Math.max(0, warrantyHours) * 3600 * 1000);
}

export type BookingTransitionAction = "accept" | "decline" | "on_the_way" | "start" | "complete" | "cancel";
export type WarrantyTransitionAction = "claim" | "commit_return" | "report_late" | "resolve" | "refuse";

export function canTransitionBooking(
  currentStatus: string,
  action: BookingTransitionAction,
  actorRole: "customer" | "worker"
): { allowed: boolean; reason?: string } {
  if (action === "accept" || action === "decline") {
    if (actorRole !== "worker") return { allowed: false, reason: "FORBIDDEN" };
    return currentStatus === "PENDING"
      ? { allowed: true }
      : { allowed: false, reason: "INVALID_STATE" };
  }
  if (action === "on_the_way") {
    if (actorRole !== "worker") return { allowed: false, reason: "FORBIDDEN" };
    return currentStatus === "ACCEPTED"
      ? { allowed: true }
      : { allowed: false, reason: "INVALID_STATE" };
  }
  if (action === "start") {
    if (actorRole !== "worker") return { allowed: false, reason: "FORBIDDEN" };
    return currentStatus === "ACCEPTED" || currentStatus === "ON_THE_WAY"
      ? { allowed: true }
      : { allowed: false, reason: "INVALID_STATE" };
  }
  if (action === "complete") {
    if (actorRole !== "worker") return { allowed: false, reason: "FORBIDDEN" };
    return currentStatus === "IN_PROGRESS"
      ? { allowed: true }
      : { allowed: false, reason: "INVALID_STATE" };
  }
  if (action === "cancel") {
    if (actorRole === "customer") {
      return ["PENDING", "ACCEPTED", "ON_THE_WAY"].includes(currentStatus)
        ? { allowed: true }
        : { allowed: false, reason: "INVALID_STATE" };
    }
    return ["PENDING", "ACCEPTED", "ON_THE_WAY", "IN_PROGRESS"].includes(currentStatus)
      ? { allowed: true }
      : { allowed: false, reason: "INVALID_STATE" };
  }
  return { allowed: false, reason: "UNKNOWN_ACTION" };
}

export function canTransitionWarrantyClaim(params: {
  bookingStatus: string;
  currentClaimStatus: "NONE" | "OPEN" | "RESOLVED" | "REFUSED";
  action: WarrantyTransitionAction;
  actorRole: "customer" | "worker";
  nowMs: number;
  warrantyEndsAtMs: number;
  warrantyHours: number;
  claimsUsed?: number;
}): { allowed: boolean; code?: string } {
  const {
    bookingStatus,
    currentClaimStatus,
    action,
    actorRole,
    nowMs,
    warrantyEndsAtMs,
    warrantyHours,
    claimsUsed = 0,
  } = params;

  if (bookingStatus !== "COMPLETED") {
    return { allowed: false, code: "BOOKING_NOT_COMPLETED" };
  }

  if (action === "claim") {
    if (actorRole !== "customer") return { allowed: false, code: "FORBIDDEN" };
    if (warrantyHours <= 0 || nowMs > warrantyEndsAtMs) return { allowed: false, code: "WARRANTY_EXPIRED" };
    if (claimsUsed >= RULES.warranty.claimCap) return { allowed: false, code: "CLAIM_CAP_REACHED" };
    if (currentClaimStatus === "OPEN") return { allowed: false, code: "CLAIM_ALREADY_OPEN" };
    return { allowed: true };
  }

  if (action === "report_late") {
    if (actorRole !== "customer") return { allowed: false, code: "FORBIDDEN" };
    return currentClaimStatus === "OPEN" ? { allowed: true } : { allowed: false, code: "INVALID_WARRANTY_STATE" };
  }

  if (action === "commit_return" || action === "resolve" || action === "refuse") {
    if (actorRole !== "worker") return { allowed: false, code: "FORBIDDEN" };
    return currentClaimStatus === "OPEN" ? { allowed: true } : { allowed: false, code: "INVALID_WARRANTY_STATE" };
  }

  return { allowed: false, code: "UNKNOWN_ACTION" };
}
