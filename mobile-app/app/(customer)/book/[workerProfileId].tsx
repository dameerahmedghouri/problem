import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { createBookingRequest, fetchWorkerById } from "../../../src/api/marketplace";
import { getCurrentOrFallbackCoords, NAWABSHAH_CENTER } from "../../../src/lib/location";

export default function CreateBookingScreen() {
  const { workerProfileId: rawWorkerProfileId } = useLocalSearchParams<{
    workerProfileId?: string | string[];
  }>();
  const workerProfileId = Array.isArray(rawWorkerProfileId)
    ? rawWorkerProfileId[0]
    : rawWorkerProfileId;
  const router = useRouter();
  const queryClient = useQueryClient();

  const workerQuery = useQuery({
    queryKey: ["worker", workerProfileId],
    queryFn: () => fetchWorkerById(workerProfileId!),
    enabled: Boolean(workerProfileId),
  });

  const [coords, setCoords] = useState({ lat: NAWABSHAH_CENTER.lat, lng: NAWABSHAH_CENTER.lng });
  const [urgency, setUrgency] = useState<"Normal" | "Urgent">("Normal");
  const [serviceMode, setServiceMode] = useState<"AT_HOME" | "AT_SHOP">("AT_HOME");
  const [description, setDescription] = useState("");
  const [addressText, setAddressText] = useState("Nawabshah");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    void getCurrentOrFallbackCoords().then((c) => setCoords({ lat: c.lat, lng: c.lng }));
  }, []);

  async function handleSubmit() {
    setErrorMsg(null);
    if (!workerProfileId) {
      setErrorMsg("Worker ID missing hai.");
      return;
    }
    if (description.trim().length < 5) {
      setErrorMsg("Apna masla kam az kam 5 letters mein likhein.");
      return;
    }
    if (addressText.trim().length < 4) {
      setErrorMsg("Mukammal pata (address) likhein.");
      return;
    }

    setSubmitting(true);
    try {
      const booking = await createBookingRequest({
        workerProfileId,
        description: `[${urgency}] ${description.trim()}`,
        addressText: addressText.trim(),
        lat: coords.lat,
        lng: coords.lng,
        serviceMode,
      });
      await queryClient.invalidateQueries({ queryKey: ["bookings"] });
      if (booking?._id) {
        router.replace(`/(customer)/booking/${booking._id}` as never);
      } else {
        router.replace("/(customer)/bookings" as never);
      }
    } catch (err) {
      if (isAxiosError(err)) {
        setErrorMsg(err.response?.data?.message || "Booking create nahi ho saki.");
      } else {
        setErrorMsg("Network error");
      }
    } finally {
      setSubmitting(false);
    }
  }

  const worker = workerQuery.data;

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 20, gap: 12 }}>
      {workerQuery.isLoading ? (
        <ActivityIndicator size="small" color="#38bdf8" />
      ) : worker ? (
        <View style={styles.summaryCard}>
          <Text style={styles.workerName}>{worker.fullName}</Text>
          <Text style={styles.workerSub}>
            {worker.category.replace("_", " ").toUpperCase()} • {worker.areaName}
          </Text>
          <Text style={styles.feeLine}>
            {serviceMode === "AT_SHOP"
              ? "At-Shop Mode: Visit Fee PKR 0 (Shop Visit)"
              : `At-Home Mode: Visit Fee PKR ${worker.visitFeePkr}`}
          </Text>
          {worker.shopAddress ? (
            <Text style={styles.workerSub}>Shop: {worker.shopAddress}</Text>
          ) : null}
          {worker.isAvailable === false ? (
            <Text style={styles.error}>Yeh worker abhi offline hai.</Text>
          ) : null}
        </View>
      ) : workerQuery.isError ? (
        <Text style={styles.error}>Worker details load nahi ho sake.</Text>
      ) : null}

      {errorMsg ? <Text style={styles.error}>{errorMsg}</Text> : null}

      <Text style={styles.label}>Service Mode (Customer Choice)</Text>
      <View style={{ flexDirection: "row", gap: 10 }}>
        {(["AT_HOME", "AT_SHOP"] as const).map((mode) => {
          const allowed = !worker?.serviceModes || worker.serviceModes.includes(mode);
          const active = serviceMode === mode;
          return (
            <TouchableOpacity
              key={mode}
              disabled={!allowed}
              style={[styles.chip, active && styles.chipActive, !allowed && { opacity: 0.45 }]}
              onPress={() => setServiceMode(mode)}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {mode === "AT_HOME" ? "At Home (On-Site)" : "At Shop (Walk-In)"}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={styles.label}>Priority</Text>
      <View style={{ flexDirection: "row", gap: 10 }}>
        {(["Normal", "Urgent"] as const).map((u) => (
          <TouchableOpacity
            key={u}
            style={[styles.chip, urgency === u && styles.chipActive]}
            onPress={() => setUrgency(u)}
          >
            <Text style={[styles.chipText, urgency === u && styles.chipTextActive]}>{u}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={styles.label}>Problem Description</Text>
      <TextInput
        style={[styles.input, { height: 96, textAlignVertical: "top" }]}
        placeholder="e.g. Kitchen sink pipe leak ho raha hai"
        placeholderTextColor="#64748b"
        multiline
        value={description}
        onChangeText={setDescription}
      />

      <Text style={styles.label}>Ghar / Dukan ka Mukammal Address</Text>
      <TextInput
        style={styles.input}
        placeholder="e.g. House 12, Society Morr, Nawabshah"
        placeholderTextColor="#64748b"
        value={addressText}
        onChangeText={setAddressText}
      />

      <TouchableOpacity style={styles.primaryBtn} onPress={() => void handleSubmit()} disabled={submitting}>
        {submitting ? (
          <ActivityIndicator color="#0b0f17" />
        ) : (
          <Text style={styles.primaryBtnText}>Confirm & Send Booking</Text>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0b0f17" },
  summaryCard: {
    backgroundColor: "#151d2b",
    borderWidth: 1,
    borderColor: "#38bdf8",
    borderRadius: 12,
    padding: 14,
    gap: 4,
  },
  workerName: { color: "#f8fafc", fontSize: 18, fontWeight: "800" },
  workerSub: { color: "#38bdf8", fontSize: 12, fontWeight: "700" },
  feeLine: { color: "#34d399", fontSize: 14, fontWeight: "700", marginTop: 4 },
  label: { color: "#cbd5e1", fontSize: 13, fontWeight: "600", marginTop: 4 },
  chip: {
    flex: 1,
    backgroundColor: "#151d2b",
    borderWidth: 1,
    borderColor: "#263349",
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
  },
  chipActive: { backgroundColor: "#0c2d48", borderColor: "#38bdf8" },
  chipText: { color: "#94a3b8", fontWeight: "700" },
  chipTextActive: { color: "#38bdf8" },
  input: {
    backgroundColor: "#151d2b",
    color: "#f8fafc",
    borderWidth: 1,
    borderColor: "#263349",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  error: {
    backgroundColor: "#451a1a",
    color: "#fca5a5",
    padding: 12,
    borderRadius: 8,
    fontSize: 13,
  },
  primaryBtn: {
    backgroundColor: "#38bdf8",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 12,
  },
  primaryBtnText: { color: "#0b0f17", fontSize: 16, fontWeight: "800" },
});
