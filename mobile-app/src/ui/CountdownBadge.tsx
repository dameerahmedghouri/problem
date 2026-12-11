import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { TOKENS } from "../theme/tokens";
import { evaluateTargetTiming } from "../utils/bookingTiming";

interface CountdownBadgeProps {
  targetIso: string;
  prefix?: string;
}

export function CountdownBadge({ targetIso, prefix = "Arrival" }: CountdownBadgeProps) {
  const [, setTick] = useState(0);

  useEffect(() => {
    const targetMs = new Date(targetIso).getTime();
    const diffMs = Math.abs(targetMs - Date.now());
    const intervalMs = diffMs < 10 * 60 * 1000 ? 1000 : 15000;
    const timer = setInterval(() => setTick((t) => t + 1), intervalMs);
    return () => clearInterval(timer);
  }, [targetIso]);

  const timing = evaluateTargetTiming(targetIso);

  let fg: string = TOKENS.colors.brand;
  let bg: string = TOKENS.colors.brandMuted;
  let label = `${prefix} in ${timing.minutesRemainingOrLate} min`;

  if (timing.status === "DUE_SOON") {
    fg = TOKENS.colors.brand;
    bg = TOKENS.colors.brandMuted;
    label = `${prefix} due in ${timing.minutesRemainingOrLate} min`;
  } else if (timing.status === "GRACE_WINDOW") {
    fg = TOKENS.colors.warning;
    bg = TOKENS.colors.warningMuted;
    label = `Grace window (${timing.minutesRemainingOrLate} min past ETA)`;
  } else if (timing.status === "LATE") {
    fg = TOKENS.colors.danger;
    bg = TOKENS.colors.dangerMuted;
    label = `${timing.minutesRemainingOrLate} min late`;
  }

  return (
    <View style={[styles.badge, { backgroundColor: bg, borderColor: fg }]}>
      <Text style={[styles.text, { color: fg }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: TOKENS.radius.pill,
    borderWidth: 1,
  },
  text: {
    fontSize: 12,
    fontWeight: "700",
  },
});
