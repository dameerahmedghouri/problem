import { APP_RULES } from "../config/rules.config";

export type TimingStatus =
  | "UPCOMING"
  | "DUE_SOON_CHECK"
  | "ON_TIME_WINDOW"
  | "LATE";

export function evaluateTargetTiming(
  targetTimeIso: string,
  nowMs: number = Date.now()
): {
  status: TimingStatus;
  minutesRemainingOrLate: number;
  canCustomerFreeCancelForDelay: boolean;
} {
  const targetMs = new Date(targetTimeIso).getTime();
  const diffMin = Math.floor((targetMs - nowMs) / 60000);
  const lateMin = Math.floor((nowMs - targetMs) / 60000);

  if (lateMin > APP_RULES.request.lateGraceMin) {
    return {
      status: "LATE",
      minutesRemainingOrLate: lateMin,
      canCustomerFreeCancelForDelay: true,
    };
  }

  if (diffMin <= APP_RULES.request.preScheduledCheckMin && diffMin > 0) {
    return {
      status: "DUE_SOON_CHECK",
      minutesRemainingOrLate: diffMin,
      canCustomerFreeCancelForDelay: false,
    };
  }

  if (diffMin <= 0) {
    return {
      status: "ON_TIME_WINDOW",
      minutesRemainingOrLate: Math.abs(diffMin),
      canCustomerFreeCancelForDelay: false,
    };
  }

  return {
    status: "UPCOMING",
    minutesRemainingOrLate: diffMin,
    canCustomerFreeCancelForDelay: false,
  };
}

export function getWarrantyCountdown(
  warrantyExpiresAtIso?: string | null,
  nowMs: number = Date.now()
): {
  hasWarranty: boolean;
  isActive: boolean;
  remainingMs: number;
  formattedLabel: string;
} {
  if (!warrantyExpiresAtIso) {
    return {
      hasWarranty: false,
      isActive: false,
      remainingMs: 0,
      formattedLabel: "No Warranty (Mutual)",
    };
  }

  const expiryMs = new Date(warrantyExpiresAtIso).getTime();
  const remainingMs = Math.max(0, expiryMs - nowMs);

  if (remainingMs <= 0) {
    return {
      hasWarranty: true,
      isActive: false,
      remainingMs: 0,
      formattedLabel: "00:00:00 (Expired)",
    };
  }

  const totalSec = Math.floor(remainingMs / 1000);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");

  return {
    hasWarranty: true,
    isActive: true,
    remainingMs,
    formattedLabel: `${pad(hours)}:${pad(mins)}:${pad(secs)} left`,
  };
}
