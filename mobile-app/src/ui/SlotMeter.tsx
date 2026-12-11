import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { TOKENS } from "../theme/tokens";

interface SlotMeterProps {
  active: number;
  max: number;
  tier: string;
}

export function SlotMeter({ active, max, tier }: SlotMeterProps) {
  const pct = max > 0 ? Math.min(100, Math.round((active / max) * 100)) : 0;
  const full = active >= max;

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Text style={styles.label}>
          Active Slots: {active}/{max}
        </Text>
        <Text style={[styles.tier, full && { color: TOKENS.colors.warning }]}>
          {tier} {full ? "(FULL)" : ""}
        </Text>
      </View>
      <View style={styles.track}>
        <View
          style={[
            styles.fill,
            {
              width: `${pct}%`,
              backgroundColor: full ? TOKENS.colors.warning : TOKENS.colors.brand,
            },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  label: { color: TOKENS.colors.textPrimary, fontSize: 13, fontWeight: "700" },
  tier: { color: TOKENS.colors.brand, fontSize: 12, fontWeight: "700" },
  track: {
    height: 6,
    borderRadius: TOKENS.radius.pill,
    backgroundColor: TOKENS.colors.surface2,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    borderRadius: TOKENS.radius.pill,
  },
});
