import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { PHASE_META, TOKENS } from "../theme/tokens";

interface StatusPillProps {
  status: string;
  labelOverride?: string;
}

export function StatusPill({ status, labelOverride }: StatusPillProps) {
  const meta = PHASE_META[status] ?? {
    label: status.replace(/_/g, " "),
    fg: TOKENS.colors.textSecondary,
    bg: TOKENS.colors.surface2,
  };

  return (
    <View style={[styles.pill, { backgroundColor: meta.bg, borderColor: meta.fg }]}>
      <View style={[styles.dot, { backgroundColor: meta.fg }]} />
      <Text style={[styles.text, { color: meta.fg }]}>{labelOverride ?? meta.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: TOKENS.radius.pill,
    borderWidth: 1,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  text: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
});
