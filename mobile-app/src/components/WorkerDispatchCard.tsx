import React, { useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  StyleSheet,
} from "react-native";
import { APP_RULES, getWorkerMaxSlots } from "../config/rules.config";

export interface DispatchCommitment {
  mode: "ASAP_ETA" | "LATER_TIME";
  etaMinutes?: number;
  scheduledForIso: string;
  label: string;
}

export interface WorkerDispatchCardProps {
  completedJobs: number;
  reliabilityScore?: number;
  recentLateCount?: number;
  activeJobsCount: number;
  onConfirmCommitment: (commitment: DispatchCommitment) => void;
}

const LATER_PRESETS_HOURS = [1, 2, 3] as const;

export function WorkerDispatchCard({
  completedJobs,
  reliabilityScore = 100,
  recentLateCount = 0,
  activeJobsCount,
  onConfirmCommitment,
}: WorkerDispatchCardProps) {
  const slotInfo = getWorkerMaxSlots(
    completedJobs,
    reliabilityScore,
    recentLateCount
  );
  const hasFreeSlot = activeJobsCount < slotInfo.maxSlots;

  const [mode, setMode] = useState<"ASAP_ETA" | "LATER_TIME">("ASAP_ETA");
  const [selectedEta, setSelectedEta] = useState<number>(30);
  const [selectedHoursLater, setSelectedHoursLater] = useState<number>(2);
  const [customTimeText, setCustomTimeText] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  function parseCustomClockTime(raw: string): Date | null {
    const trimmed = raw.trim();
    // Supports HH:MM (24h, e.g., 16:30) or H:MM AM/PM (e.g., 4:30 PM)
    const match24 = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(trimmed);
    const now = new Date();

    if (match24) {
      const target = new Date(now);
      target.setHours(Number(match24[1]), Number(match24[2]), 0, 0);
      if (target.getTime() <= now.getTime()) {
        target.setDate(target.getDate() + 1);
      }
      return target;
    }

    const match12 = /^(1[0-2]|0?[1-9]):([0-5]\d)\s*(AM|PM|am|pm)$/.exec(
      trimmed
    );
    if (match12) {
      let hours = Number(match12[1]) % 12;
      const mins = Number(match12[2]);
      const meridiem = match12[3].toUpperCase();
      if (meridiem === "PM") hours += 12;

      const target = new Date(now);
      target.setHours(hours, mins, 0, 0);
      if (target.getTime() <= now.getTime()) {
        target.setDate(target.getDate() + 1);
      }
      return target;
    }

    return null;
  }

  function handleConfirm() {
    setErrorMsg(null);
    if (!hasFreeSlot) {
      setErrorMsg(
        `All ${slotInfo.maxSlots} active job slots for ${slotInfo.tier} tier are full.`
      );
      return;
    }

    const nowMs = Date.now();
    if (mode === "ASAP_ETA") {
      const targetDate = new Date(nowMs + selectedEta * 60 * 1000);
      onConfirmCommitment({
        mode: "ASAP_ETA",
        etaMinutes: selectedEta,
        scheduledForIso: targetDate.toISOString(),
        label: `Arriving in ${selectedEta} mins`,
      });
      return;
    }

    if (customTimeText.trim().length > 0) {
      const parsed = parseCustomClockTime(customTimeText);
      if (!parsed) {
        setErrorMsg("Enter valid time like 16:30 or 4:30 PM.");
        return;
      }
      onConfirmCommitment({
        mode: "LATER_TIME",
        scheduledForIso: parsed.toISOString(),
        label: `Scheduled for ${customTimeText.trim()}`,
      });
      return;
    }

    const targetDate = new Date(nowMs + selectedHoursLater * 60 * 60 * 1000);
    onConfirmCommitment({
      mode: "LATER_TIME",
      scheduledForIso: targetDate.toISOString(),
      label: `Scheduled in ${selectedHoursLater}h (${targetDate.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })})`,
    });
  }

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Active Slots & Time Commitment</Text>
        <View style={styles.slotPill}>
          <Text style={styles.slotPillText}>
            {activeJobsCount}/{slotInfo.maxSlots} Slots ({slotInfo.tier})
          </Text>
        </View>
      </View>

      <Text style={styles.meta}>
        Reliability: {reliabilityScore}% • Reminder sent{" "}
        {APP_RULES.request.preScheduledCheckMin}m before scheduled time
      </Text>

      <View style={styles.modeSwitch}>
        <TouchableOpacity
          style={[styles.modeBtn, mode === "ASAP_ETA" && styles.modeBtnActive]}
          onPress={() => setMode("ASAP_ETA")}
        >
          <Text
            style={[
              styles.modeBtnText,
              mode === "ASAP_ETA" && styles.modeBtnTextActive,
            ]}
          >
            Quick ETA (Now)
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.modeBtn,
            mode === "LATER_TIME" && styles.modeBtnActive,
          ]}
          onPress={() => setMode("LATER_TIME")}
        >
          <Text
            style={[
              styles.modeBtnText,
              mode === "LATER_TIME" && styles.modeBtnTextActive,
            ]}
          >
            Later / Specific Time
          </Text>
        </TouchableOpacity>
      </View>

      {mode === "ASAP_ETA" ? (
        <View style={styles.chipRow}>
          {APP_RULES.request.etaOptionsMin.map((min) => {
            const active = selectedEta === min;
            return (
              <TouchableOpacity
                key={min}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setSelectedEta(min)}
              >
                <Text
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {min} min
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          <View style={styles.chipRow}>
            {LATER_PRESETS_HOURS.map((hrs) => {
              const active =
                customTimeText.trim().length === 0 && selectedHoursLater === hrs;
              return (
                <TouchableOpacity
                  key={hrs}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => {
                    setCustomTimeText("");
                    setSelectedHoursLater(hrs);
                  }}
                >
                  <Text
                    style={[styles.chipText, active && styles.chipTextActive]}
                  >
                    +{hrs} hr{hrs > 1 ? "s" : ""} later
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <TextInput
            style={styles.input}
            placeholder="Or exact time (e.g. 4:30 PM or 18:00)"
            placeholderTextColor="#64748b"
            value={customTimeText}
            onChangeText={setCustomTimeText}
          />
        </View>
      )}

      {errorMsg ? <Text style={styles.error}>{errorMsg}</Text> : null}

      <TouchableOpacity
        style={[styles.confirmBtn, !hasFreeSlot && styles.confirmBtnDisabled]}
        disabled={!hasFreeSlot}
        onPress={handleConfirm}
      >
        <Text style={styles.confirmBtnText}>
          {hasFreeSlot ? "Confirm Time Commitment" : "No Free Slot Available"}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#151d2b",
    borderWidth: 1,
    borderColor: "#263349",
    borderRadius: 12,
    padding: 16,
    gap: 12,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  title: { color: "#f8fafc", fontSize: 15, fontWeight: "800", flex: 1 },
  slotPill: {
    backgroundColor: "#0c2d48",
    borderWidth: 1,
    borderColor: "#38bdf8",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  slotPillText: { color: "#38bdf8", fontSize: 11, fontWeight: "800" },
  meta: { color: "#94a3b8", fontSize: 12 },
  modeSwitch: { flexDirection: "row", gap: 8 },
  modeBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: "#0d131f",
    borderWidth: 1,
    borderColor: "#263349",
    alignItems: "center",
  },
  modeBtnActive: {
    backgroundColor: "#0c2d48",
    borderColor: "#38bdf8",
  },
  modeBtnText: { color: "#94a3b8", fontSize: 12, fontWeight: "700" },
  modeBtnTextActive: { color: "#f8fafc", fontWeight: "800" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: "#0d131f",
    borderWidth: 1,
    borderColor: "#263349",
  },
  chipActive: {
    backgroundColor: "#38bdf8",
    borderColor: "#38bdf8",
  },
  chipText: { color: "#cbd5e1", fontSize: 12, fontWeight: "700" },
  chipTextActive: { color: "#0b0f17", fontWeight: "800" },
  input: {
    backgroundColor: "#0d131f",
    borderWidth: 1,
    borderColor: "#263349",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#f8fafc",
    fontSize: 13,
  },
  error: {
    backgroundColor: "#451a1a",
    color: "#fca5a5",
    padding: 10,
    borderRadius: 8,
    fontSize: 12,
  },
  confirmBtn: {
    backgroundColor: "#38bdf8",
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: "center",
  },
  confirmBtnDisabled: {
    backgroundColor: "#1e293b",
  },
  confirmBtnText: { color: "#0b0f17", fontWeight: "800", fontSize: 14 },
});
