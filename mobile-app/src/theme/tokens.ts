export const TOKENS = {
  colors: {
    bg: "#090D14",
    surface1: "#111827",
    surface2: "#1F2937",
    border: "#263244",
    brand: "#38BDF8",
    brandMuted: "rgba(56, 189, 248, 0.14)",
    textPrimary: "#F8FAFC",
    textSecondary: "#94A3B8",
    textMuted: "#64748B",
    success: "#22C55E",
    successMuted: "rgba(34, 197, 94, 0.14)",
    warning: "#F59E0B",
    warningMuted: "rgba(245, 158, 11, 0.14)",
    danger: "#EF4444",
    dangerMuted: "rgba(239, 68, 68, 0.14)",
    info: "#38BDF8",
    infoMuted: "rgba(56, 189, 248, 0.14)",
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
  },
  radius: {
    card: 12,
    sheet: 16,
    pill: 999,
  },
} as const;

export const PHASE_META: Record<
  string,
  { label: string; fg: string; bg: string }
> = {
  PENDING: { label: "Awaiting Worker", fg: TOKENS.colors.info, bg: TOKENS.colors.infoMuted },
  ACCEPTED: { label: "Accepted", fg: TOKENS.colors.brand, bg: TOKENS.colors.brandMuted },
  ON_THE_WAY: { label: "Worker En Route", fg: TOKENS.colors.brand, bg: TOKENS.colors.brandMuted },
  IN_PROGRESS: { label: "Work In Progress", fg: TOKENS.colors.warning, bg: TOKENS.colors.warningMuted },
  COMPLETED: { label: "Completed", fg: TOKENS.colors.success, bg: TOKENS.colors.successMuted },
  CANCELLED: { label: "Cancelled", fg: TOKENS.colors.danger, bg: TOKENS.colors.dangerMuted },
  OPEN: { label: "Warranty Open", fg: TOKENS.colors.warning, bg: TOKENS.colors.warningMuted },
  RESOLVED: { label: "Warranty Resolved", fg: TOKENS.colors.success, bg: TOKENS.colors.successMuted },
  REFUSED: { label: "Warranty Refused", fg: TOKENS.colors.danger, bg: TOKENS.colors.dangerMuted },
};
