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
