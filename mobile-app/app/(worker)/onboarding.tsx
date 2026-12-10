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
import { useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import {
  fetchMyWorkerProfile,
  saveWorkerProfile,
  WorkerCategorySlug,
} from "../../src/api/worker";
import { NAWABSHAH_CENTER } from "../../src/lib/location";

const CATEGORIES: { slug: WorkerCategorySlug; label: string }[] = [
  { slug: "plumber", label: "Plumber" },
  { slug: "electrician", label: "Electrician" },
  { slug: "ac_technician", label: "AC Technician" },
  { slug: "carpenter", label: "Carpenter" },
  { slug: "painter", label: "Painter" },
  { slug: "appliance_repair", label: "Appliance Repair" },
];

const RADII: (1 | 3 | 5 | 10)[] = [1, 3, 5, 10];

export default function WorkerOnboardingScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const profileQuery = useQuery({
    queryKey: ["worker-profile"],
    queryFn: fetchMyWorkerProfile,
  });

  const [initialized, setInitialized] = useState(false);
  const [category, setCategory] = useState<WorkerCategorySlug>("plumber");
  const [experienceYears, setExperienceYears] = useState("3");
  const [visitFeePkr, setVisitFeePkr] = useState("500");
  const [hourlyRatePkr, setHourlyRatePkr] = useState("1000");
  const [serviceRadiusKm, setServiceRadiusKm] = useState<1 | 3 | 5 | 10>(5);
  const [areaName, setAreaName] = useState("Nawabshah");
  const [modeChoice, setModeChoice] = useState<"AT_HOME" | "AT_SHOP" | "BOTH">("BOTH");
  const [shopAddress, setShopAddress] = useState("");
  const [bio, setBio] = useState("");
  const [lat, setLat] = useState(NAWABSHAH_CENTER.lat);
  const [lng, setLng] = useState(NAWABSHAH_CENTER.lng);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (initialized || !profileQuery.data) return;
    const p = profileQuery.data;
    if (p.category) setCategory(p.category);
    if (typeof p.experienceYears === "number") setExperienceYears(String(p.experienceYears));
    if (typeof p.visitFeePkr === "number") setVisitFeePkr(String(p.visitFeePkr));
    if (typeof p.hourlyRatePkr === "number") setHourlyRatePkr(String(p.hourlyRatePkr));
    if (p.serviceRadiusKm) setServiceRadiusKm(p.serviceRadiusKm);
    if (p.areaName) setAreaName(p.areaName);
    if (p.shopAddress) setShopAddress(p.shopAddress);
    if (Array.isArray(p.serviceModes) && p.serviceModes.length > 0) {
      const hasHome = p.serviceModes.includes("AT_HOME");
      const hasShop = p.serviceModes.includes("AT_SHOP");
      if (hasHome && hasShop) setModeChoice("BOTH");
      else if (hasShop) setModeChoice("AT_SHOP");
      else setModeChoice("AT_HOME");
    }
    if (p.bio) setBio(p.bio);
    if (p.location?.coordinates?.length === 2) {
      setLng(p.location.coordinates[0]);
      setLat(p.location.coordinates[1]);
    }
    setInitialized(true);
  }, [profileQuery.data, initialized]);

  const mutation = useMutation({
    mutationFn: () =>
      saveWorkerProfile({
        category,
        experienceYears: Number(experienceYears) || 0,
        visitFeePkr: Number(visitFeePkr) || 500,
        hourlyRatePkr: Number(hourlyRatePkr) || 1000,
        serviceRadiusKm,
        areaName: areaName.trim() || "Nawabshah",
        bio: bio.trim(),
        lat,
        lng,
        serviceModes:
          modeChoice === "BOTH"
            ? ["AT_HOME", "AT_SHOP"]
            : [modeChoice],
        shopAddress: shopAddress.trim(),
      }),
    onSuccess: async () => {
      setErrorMsg(null);
      setSavedMsg("Profile, rates, aur bio save ho gaye!");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["worker-profile"] }),
        queryClient.invalidateQueries({ queryKey: ["nearby-workers"] }),
      ]);
    },
    onError: (err) => {
      setSavedMsg(null);
      setErrorMsg(
        isAxiosError(err) ? err.response?.data?.message || "Profile save nahi ho saka" : "Error"
      );
    },
  });

  if (profileQuery.isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#38bdf8" />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: 20, gap: 12, paddingBottom: 40 }}
    >
      <View style={styles.editBanner}>
        <Text style={styles.editTag}>EDIT PROFILE MODE</Text>
        <Text style={styles.title}>Skill, Fees & Bio Update Karein</Text>
        <Text style={styles.sub}>Apni details change karke neeche Save Changes dabayein</Text>
      </View>

      {savedMsg ? <Text style={styles.success}>{savedMsg}</Text> : null}
      {errorMsg ? <Text style={styles.error}>{errorMsg}</Text> : null}

      <Text style={styles.label}>Service Category</Text>
      <View style={styles.wrapRow}>
        {CATEGORIES.map((c) => {
          const active = category === c.slug;
          return (
            <TouchableOpacity
              key={c.slug}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => setCategory(c.slug)}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{c.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={styles.label}>Experience (Years)</Text>
      <TextInput
        style={styles.input}
        keyboardType="number-pad"
        value={experienceYears}
        onChangeText={setExperienceYears}
      />

      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>Visit Fee (PKR)</Text>
          <TextInput
            style={styles.input}
            keyboardType="number-pad"
            value={visitFeePkr}
            onChangeText={setVisitFeePkr}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>Hourly Rate (PKR)</Text>
          <TextInput
            style={styles.input}
            keyboardType="number-pad"
            value={hourlyRatePkr}
            onChangeText={setHourlyRatePkr}
          />
        </View>
      </View>

      <Text style={styles.label}>Service Radius (km)</Text>
      <View style={styles.wrapRow}>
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

      <Text style={styles.label}>Service Mode Availability</Text>
      <View style={styles.wrapRow}>
        {(["BOTH", "AT_HOME", "AT_SHOP"] as const).map((m) => {
          const active = modeChoice === m;
          const label = m === "BOTH" ? "At Home + At Shop" : m === "AT_HOME" ? "At Home Only" : "At Shop Only";
          return (
            <TouchableOpacity
              key={m}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => setModeChoice(m)}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {modeChoice !== "AT_HOME" ? (
        <>
          <Text style={styles.label}>Dukaan / Shop Address</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. Shop 4, Main Market near Tower Chowk, Nawabshah"
            placeholderTextColor="#64748b"
            value={shopAddress}
            onChangeText={setShopAddress}
          />
        </>
      ) : null}

      <Text style={styles.label}>City / Area Name</Text>
      <TextInput style={styles.input} value={areaName} onChangeText={setAreaName} />

      <Text style={styles.label}>About Your Work (Bio)</Text>
      <TextInput
        style={[styles.input, { height: 90, textAlignVertical: "top" }]}
        multiline
        placeholder="Apne kaam ki detail, tools, aur timing likhein..."
        placeholderTextColor="#64748b"
        value={bio}
        onChangeText={setBio}
      />

      <TouchableOpacity
        style={styles.saveBtn}
        onPress={() => mutation.mutate()}
        disabled={mutation.isPending}
      >
        {mutation.isPending ? (
          <ActivityIndicator color="#0b0f17" />
        ) : (
          <Text style={styles.saveText}>Save Changes</Text>
        )}
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.backBtn}
        onPress={() => router.replace("/(worker)/profile" as never)}
      >
        <Text style={styles.backText}>Back to Worker Profile</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0b0f17" },
  center: { flex: 1, backgroundColor: "#0b0f17", justifyContent: "center", alignItems: "center" },
  editBanner: {
    backgroundColor: "#151d2b",
    borderWidth: 1,
    borderColor: "#263349",
    borderRadius: 12,
    padding: 14,
    gap: 4,
  },
  editTag: { color: "#38bdf8", fontSize: 11, fontWeight: "800", letterSpacing: 0.8 },
  title: { color: "#f8fafc", fontSize: 20, fontWeight: "800" },
  sub: { color: "#94a3b8", fontSize: 13 },
  label: { color: "#cbd5e1", fontSize: 13, fontWeight: "600", marginTop: 4 },
  wrapRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    backgroundColor: "#151d2b",
    borderWidth: 1,
    borderColor: "#263349",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  chipActive: { backgroundColor: "#0c2d48", borderColor: "#38bdf8" },
  chipText: { color: "#94a3b8", fontSize: 13, fontWeight: "600" },
  chipTextActive: { color: "#38bdf8" },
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
  saveBtn: {
    backgroundColor: "#38bdf8",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 10,
  },
  saveText: { color: "#0b0f17", fontSize: 16, fontWeight: "800" },
  backBtn: {
    backgroundColor: "#151d2b",
    borderWidth: 1,
    borderColor: "#263349",
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  backText: { color: "#cbd5e1", fontSize: 14, fontWeight: "700" },
  success: {
    backgroundColor: "#064e3b",
    color: "#a7f3d0",
    padding: 12,
    borderRadius: 8,
    fontSize: 13,
    fontWeight: "700",
  },
  error: {
    backgroundColor: "#451a1a",
    color: "#fca5a5",
    padding: 12,
    borderRadius: 8,
    fontSize: 13,
  },
});
