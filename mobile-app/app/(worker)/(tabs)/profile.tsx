import React, { useState } from "react";
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { VideoView, useVideoPlayer } from "expo-video";
import { fetchMyWorkerProfile } from "../../../src/api/worker";
import { useSession } from "../../../src/store/session";
import { logoutOnServer } from "../../../src/api/auth";
import { tokenStorage } from "../../../src/lib/secureStorage";
import {
  addWorkerPortfolioMedia,
  pickAnyMediaAsset,
  PortfolioMediaItem,
  removeWorkerPortfolioMedia,
  saveUserAvatarUrl,
  saveWorkerVerificationDoc,
  uploadAssetToCloudinary,
} from "../../../src/lib/cloudinaryUpload";

function PortfolioVideoPreview({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });

  return <VideoView player={player} style={styles.mediaThumb} contentFit="cover" />;
}

export default function WorkerProfileTabScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const user = useSession((s) => s.user);
  const signOut = useSession((s) => s.signOut);

  const [avatarUrl, setAvatarUrl] = useState<string>("");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const profileQuery = useQuery({
    queryKey: ["worker-profile"],
    queryFn: fetchMyWorkerProfile,
  });

  const removeMutation = useMutation({
    mutationFn: (url: string) => removeWorkerPortfolioMedia(url),
    onSuccess: async () => {
      setStatusMsg("Portfolio item delete ho gaya.");
      await queryClient.invalidateQueries({ queryKey: ["worker-profile"] });
    },
  });

  const p = profileQuery.data;
  const mediaList: PortfolioMediaItem[] = p?.portfolioMedia ?? [];
  const effectiveAvatar = avatarUrl || (user as any)?.avatarUrl || "";

  async function handleAvatarUpload() {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const asset = await pickAnyMediaAsset(false);
      if (!asset) return;
      setBusyAction("avatar");
      const url = await uploadAssetToCloudinary(asset, "avatar", "image");
      await saveUserAvatarUrl(url);
      setAvatarUrl(url);
      setStatusMsg("Profile photo save ho gayi!");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["worker-profile"] }),
        queryClient.invalidateQueries({ queryKey: ["nearby-workers"] }),
      ]);
    } catch (err: any) {
      setErrorMsg(err?.message || "Avatar upload nahi ho saki.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleVerificationUpload() {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const asset = await pickAnyMediaAsset(false);
      if (!asset) return;
      setBusyAction("verify");
      const url = await uploadAssetToCloudinary(asset, "verification", "image");
      await saveWorkerVerificationDoc(url);
      setStatusMsg("CNIC / ID document upload aur verify ho gaya!");
      await queryClient.invalidateQueries({ queryKey: ["worker-profile"] });
    } catch (err: any) {
      setErrorMsg(err?.message || "Verification upload nahi ho saka.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleAddPortfolio() {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const asset = await pickAnyMediaAsset(true);
      if (!asset) return;
      const detectedType = asset.mediaType;
      setBusyAction("portfolio");
      const url = await uploadAssetToCloudinary(asset, "portfolio", detectedType);
      await addWorkerPortfolioMedia({
        url,
        type: detectedType,
        caption: detectedType === "video" ? "Work demo video" : "Completed work photo",
      });
      setStatusMsg(
        detectedType === "video"
          ? "Work video portfolio mein add ho gayi!"
          : "Work photo portfolio mein add ho gayi!"
      );
      await queryClient.invalidateQueries({ queryKey: ["worker-profile"] });
    } catch (err: any) {
      setErrorMsg(err?.message || "Media upload nahi ho saka.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleLogout() {
    const refresh = await tokenStorage.getRefreshToken();
    await signOut(() => logoutOnServer(refresh));
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: 18, gap: 14, paddingBottom: 40 }}
    >
      {statusMsg ? <Text style={styles.success}>{statusMsg}</Text> : null}
      {errorMsg ? <Text style={styles.error}>{errorMsg}</Text> : null}

      <View style={styles.card}>
        <View style={styles.headerRow}>
          {effectiveAvatar ? (
            <Image source={{ uri: effectiveAvatar }} style={styles.avatar} />
          ) : (
            <View style={styles.avatarPlaceholder}>
              <Text style={styles.avatarInitial}>
                {(user?.fullName?.[0] ?? "W").toUpperCase()}
              </Text>
            </View>
          )}
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={styles.name}>{user?.fullName ?? "Worker"}</Text>
            <Text style={styles.verifiedTag}>
              {p?.isIdVerified
                ? "✓ ID Verified Karigar"
                : p?.verificationStatus === "pending" || p?.verificationDocUrl
                ? "⏳ CNIC Review Pending"
                : "ID Not Verified"}
            </Text>
            <TouchableOpacity
              style={styles.smallBtn}
              onPress={() => void handleAvatarUpload()}
              disabled={Boolean(busyAction)}
            >
              <Text style={styles.smallBtnText}>
                {busyAction === "avatar" ? "Uploading..." : "Change Profile Photo"}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <Text style={styles.meta}>Phone: {user?.phoneNumber ?? "—"}</Text>
        <Text style={styles.meta}>
          Category: {p?.category ? p.category.replace("_", " ").toUpperCase() : "Not set"}
        </Text>
        <Text style={styles.meta}>
          Visit Fee: {p?.visitFeePkr ? `PKR ${p.visitFeePkr}` : "—"} • Hourly:{" "}
          {p?.hourlyRatePkr ? `PKR ${p.hourlyRatePkr}` : "—"}
        </Text>
        <Text style={styles.meta}>
          Area: {p?.areaName ?? "Nawabshah"} • Radius: {p?.serviceRadiusKm ?? 5} km
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>ID / CNIC Verification</Text>
        <Text style={styles.hint}>
          Ek hi button se photo/file chunein (Max 5 MB, JPG/PNG/WEBP).
        </Text>
        <TouchableOpacity
          style={styles.secondaryBtn}
          onPress={() => void handleVerificationUpload()}
          disabled={Boolean(busyAction)}
        >
          {busyAction === "verify" ? (
            <ActivityIndicator color="#38bdf8" />
          ) : (
            <Text style={styles.secondaryBtnText}>
              {p?.verificationDocUrl ? "Update ID Document" : "Upload CNIC / ID"}
            </Text>
          )}
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Kaam Ki Photos & Videos ({mediaList.length})</Text>
        <Text style={styles.hint}>
          Gallery / Files se Photo ya Video chunein (Photo max 5 MB, Video max 25 MB)
        </Text>
        <TouchableOpacity
          style={styles.primaryBtn}
          onPress={() => void handleAddPortfolio()}
          disabled={Boolean(busyAction)}
        >
          <Text style={styles.primaryText}>
            {busyAction === "portfolio" ? "Uploading..." : "+ Add Photo or Video"}
          </Text>
        </TouchableOpacity>

        <View style={styles.grid}>
          {mediaList.map((item, idx) => (
            <View key={`${item.url}-${idx}`} style={styles.mediaCard}>
              {item.type === "video" ? (
                <PortfolioVideoPreview uri={item.url} />
              ) : (
                <Image source={{ uri: item.url }} style={styles.mediaThumb} />
              )}
              <View style={styles.mediaFooter}>
                <Text style={styles.mediaType}>{item.type.toUpperCase()}</Text>
                <TouchableOpacity onPress={() => removeMutation.mutate(item.url)}>
                  <Text style={styles.deleteText}>Remove</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      </View>

      <TouchableOpacity
        style={styles.secondaryBtn}
        onPress={() => router.push("/(worker)/onboarding" as never)}
      >
        <Text style={styles.secondaryBtnText}>Edit Full Skill & Rates Setup</Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.logoutBtn} onPress={() => void handleLogout()}>
        <Text style={styles.logoutText}>Logout</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0b0f17" },
  card: {
    backgroundColor: "#151d2b",
    borderWidth: 1,
    borderColor: "#263349",
    borderRadius: 12,
    padding: 16,
    gap: 10,
  },
  headerRow: { flexDirection: "row", gap: 14, alignItems: "center" },
  avatar: { width: 72, height: 72, borderRadius: 36, borderWidth: 2, borderColor: "#38bdf8" },
  avatarPlaceholder: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#0c2d48",
    borderWidth: 2,
    borderColor: "#38bdf8",
    justifyContent: "center",
    alignItems: "center",
  },
  avatarInitial: { color: "#38bdf8", fontSize: 26, fontWeight: "800" },
  verifiedTag: { color: "#34d399", fontSize: 12, fontWeight: "700" },
  smallBtn: {
    alignSelf: "flex-start",
    backgroundColor: "#38bdf8",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  smallBtnText: { color: "#0b0f17", fontWeight: "800", fontSize: 12 },
  name: { color: "#f8fafc", fontSize: 19, fontWeight: "800" },
  meta: { color: "#cbd5e1", fontSize: 13 },
  sectionTitle: { color: "#f8fafc", fontSize: 16, fontWeight: "800" },
  hint: { color: "#94a3b8", fontSize: 12 },
  secondaryBtn: {
    backgroundColor: "#0c2d48",
    borderWidth: 1,
    borderColor: "#38bdf8",
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: "center",
  },
  secondaryBtnText: { color: "#38bdf8", fontWeight: "700", fontSize: 13 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 4 },
  mediaCard: {
    width: "48%",
    backgroundColor: "#0d131f",
    borderRadius: 10,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#263349",
  },
  mediaThumb: { width: "100%", height: 120, backgroundColor: "#0b0f17" },
  mediaFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  mediaType: { color: "#94a3b8", fontSize: 10, fontWeight: "800" },
  deleteText: { color: "#f87171", fontSize: 11, fontWeight: "700" },
  primaryBtn: {
    backgroundColor: "#38bdf8",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
  },
  primaryText: { color: "#0b0f17", fontWeight: "800", fontSize: 15 },
  logoutBtn: {
    backgroundColor: "#451a1a",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
  },
  logoutText: { color: "#fca5a5", fontWeight: "800", fontSize: 15 },
  success: { backgroundColor: "#064e3b", color: "#a7f3d0", padding: 10, borderRadius: 8, fontSize: 13 },
  error: { backgroundColor: "#451a1a", color: "#fca5a5", padding: 10, borderRadius: 8, fontSize: 13 },
});
