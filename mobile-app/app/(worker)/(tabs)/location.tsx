import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { fetchMyWorkerProfile, saveWorkerProfile, WorkerCategorySlug } from "../../../src/api/worker";
import { getCurrentOrFallbackCoords, NAWABSHAH_CENTER } from "../../../src/lib/location";
import { MapboxPinMap } from "../../../src/components/MapboxPinMap";

const RADII: (1 | 3 | 5 | 10)[] = [1, 3, 5, 10];

export default function WorkerLocationMapScreen() {
  const queryClient = useQueryClient();

  const profileQuery = useQuery({
    queryKey: ["worker-profile"],
    queryFn: fetchMyWorkerProfile,
  });

  const [lat, setLat] = useState(NAWABSHAH_CENTER.lat);
  const [lng, setLng] = useState(NAWABSHAH_CENTER.lng);
  const [areaName, setAreaName] = useState("Nawabshah");
  const [serviceRadiusKm, setServiceRadiusKm] = useState<1 | 3 | 5 | 10>(5);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const p = profileQuery.data;
    if (p?.location?.coordinates?.length === 2) {
      setLng(p.location.coordinates[0]);
      setLat(p.location.coordinates[1]);
      setAreaName(p.areaName || "Nawabshah");
      setServiceRadiusKm(p.serviceRadiusKm || 5);
    } else {
      void getCurrentOrFallbackCoords().then((c) => {
        setLat(c.lat);
        setLng(c.lng);
      });
    }
  }, [profileQuery.data]);

  const saveMutation = useMutation({
    mutationFn: () => {
      const p = profileQuery.data;
      return saveWorkerProfile({
        category: (p?.category as WorkerCategorySlug) || "plumber",
        experienceYears: p?.experienceYears ?? 2,
        bio: p?.bio ?? "",
        visitFeePkr: p?.visitFeePkr ?? 500,
        hourlyRatePkr: p?.hourlyRatePkr ?? 1000,
        serviceRadiusKm,
        areaName: areaName.trim() || "Nawabshah",
        lat,
        lng,
      });
    },
    onSuccess: async () => {
      setErrorMsg(null);
      setSavedMsg("Map location aur service radius save ho gaya!");
      await queryClient.invalidateQueries({ queryKey: ["worker-profile"] });
      await queryClient.invalidateQueries({ queryKey: ["nearby-workers"] });
    },
    onError: (err) => {
      setErrorMsg(
        isAxiosError(err) ? err.response?.data?.message || "Location save nahi ho saki" : "Error"
      );
    },
  });

  async function handleUseGps() {
    const c = await getCurrentOrFallbackCoords();
    setLat(c.lat);
    setLng(c.lng);
    setSavedMsg(c.isLiveGps ? "Live GPS pin set ho gaya" : "Nawabshah center pin set ho gaya");
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 32 }}>
      <Text style={styles.title}>Apni Map Location Set Karein</Text>
      <Text style={styles.sub}>
        Register karne ke baad map par apna area pin set karein taake qareebi customers aap ko dhoond sakein.
      </Text>

      {savedMsg ? <Text style={styles.success}>{savedMsg}</Text> : null}
      {errorMsg ? <Text style={styles.error}>{errorMsg}</Text> : null}

      <MapboxPinMap
        lat={lat}
        lng={lng}
        editable
        height={220}
        onChangeCoords={(next) => {
          setLat(next.lat);
          setLng(next.lng);
          if (next.areaName) setAreaName(next.areaName);
        }}
      />

      <TouchableOpacity style={styles.gpsBtn} onPress={() => void handleUseGps()}>
        <Text style={styles.gpsBtnText}>Use Current GPS / Nawabshah Center</Text>
      </TouchableOpacity>

      <Text style={styles.label}>Area / Mohalla Name</Text>
      <TextInput
        style={styles.input}
        value={areaName}
        onChangeText={setAreaName}
        placeholder="e.g. Society Morr, Nawabshah"
        placeholderTextColor="#64748b"
      />

      <Text style={styles.label}>Service Radius</Text>
      <View style={styles.row}>
        {RADII.map((r) => (
          <TouchableOpacity
            key={r}
            style={[styles.chip, serviceRadiusKm === r && styles.chipActive]}
            onPress={() => setServiceRadiusKm(r)}
          >
            <Text style={[styles.chipText, serviceRadiusKm === r && styles.chipTextActive]}>
              {r} km
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <TouchableOpacity
        style={styles.saveBtn}
        onPress={() => saveMutation.mutate()}
        disabled={saveMutation.isPending}
      >
        {saveMutation.isPending ? (
          <ActivityIndicator color="#0b0f17" />
        ) : (
          <Text style={styles.saveBtnText}>Save Location</Text>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0b0f17" },
  title: { color: "#f8fafc", fontSize: 20, fontWeight: "800" },
  sub: { color: "#94a3b8", fontSize: 13 },
  label: { color: "#cbd5e1", fontSize: 13, fontWeight: "700" },
  input: {
    backgroundColor: "#151d2b",
    color: "#f8fafc",
    borderWidth: 1,
    borderColor: "#263349",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
  },
  row: { flexDirection: "row", gap: 8 },
  chip: {
    flex: 1,
    backgroundColor: "#151d2b",
    borderWidth: 1,
    borderColor: "#263349",
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
  },
  chipActive: { backgroundColor: "#0c2d48", borderColor: "#38bdf8" },
  chipText: { color: "#94a3b8", fontWeight: "700", fontSize: 13 },
  chipTextActive: { color: "#38bdf8" },
  gpsBtn: {
    backgroundColor: "#151d2b",
    borderWidth: 1,
    borderColor: "#38bdf8",
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: "center",
  },
  gpsBtnText: { color: "#38bdf8", fontWeight: "700", fontSize: 13 },
  saveBtn: {
    backgroundColor: "#38bdf8",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 4,
  },
  saveBtnText: { color: "#0b0f17", fontWeight: "800", fontSize: 15 },
  success: { backgroundColor: "#064e3b", color: "#a7f3d0", padding: 10, borderRadius: 8, fontSize: 13 },
  error: { backgroundColor: "#451a1a", color: "#fca5a5", padding: 10, borderRadius: 8, fontSize: 13 },
});
