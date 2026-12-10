import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { useSession } from "../../../src/store/session";
import { getCurrentOrFallbackCoords, NAWABSHAH_CENTER } from "../../../src/lib/location";
import { logoutOnServer } from "../../../src/api/auth";
import { tokenStorage } from "../../../src/lib/secureStorage";
import {
  pickMediaAsset,
  saveUserAvatarUrl,
  uploadAssetToCloudinary,
} from "../../../src/lib/cloudinaryUpload";

export default function CustomerProfileScreen() {
  const user = useSession((s) => s.user);
  const signOut = useSession((s) => s.signOut);

  const [avatarUrl, setAvatarUrl] = useState<string>("");
  const effectiveAvatar = avatarUrl || user?.avatarUrl || "";
  const [uploading, setUploading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [coords, setCoords] = useState({
    lat: NAWABSHAH_CENTER.lat,
    lng: NAWABSHAH_CENTER.lng,
    isLiveGps: false,
  });

  useEffect(() => {
    void getCurrentOrFallbackCoords().then(setCoords);
  }, []);

  async function handlePickAvatar() {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const asset = await pickMediaAsset("images");
      if (!asset) return;
      setUploading(true);
      const url = await uploadAssetToCloudinary(asset, "avatar", "image");
      await saveUserAvatarUrl(url);
      setAvatarUrl(url);
      setStatusMsg("Profile photo Cloudinary par save ho gayi!");
    } catch (err: any) {
      setErrorMsg(err?.message || "Photo upload nahi ho saki.");
    } finally {
      setUploading(false);
    }
  }

  async function handleLogout() {
    const refresh = await tokenStorage.getRefreshToken();
    await signOut(() => logoutOnServer(refresh));
  }

  return (
    <View style={styles.container}>
      {statusMsg ? <Text style={styles.success}>{statusMsg}</Text> : null}
      {errorMsg ? <Text style={styles.error}>{errorMsg}</Text> : null}

      <View style={styles.card}>
        <View style={styles.avatarRow}>
          {effectiveAvatar ? (
            <Image source={{ uri: effectiveAvatar }} style={styles.avatar} />
          ) : (
            <View style={styles.avatarPlaceholder}>
              <Text style={styles.avatarInitial}>
                {(user?.fullName?.[0] ?? "C").toUpperCase()}
              </Text>
            </View>
          )}
          <TouchableOpacity
            style={styles.photoBtn}
            onPress={() => void handlePickAvatar()}
            disabled={uploading}
          >
            {uploading ? (
              <ActivityIndicator size="small" color="#0b0f17" />
            ) : (
              <Text style={styles.photoBtnText}>Change Profile Photo</Text>
            )}
          </TouchableOpacity>
        </View>

        <Text style={styles.name}>{user?.fullName ?? "Customer"}</Text>
        <Text style={styles.meta}>Phone: {user?.phoneNumber ?? "—"}</Text>
        <Text style={styles.meta}>Role: Customer</Text>
        <Text style={styles.meta}>
          Location: {coords.lat}, {coords.lng} ({coords.isLiveGps ? "Live GPS" : "Nawabshah Default"})
        </Text>
      </View>

      <TouchableOpacity style={styles.logoutBtn} onPress={() => void handleLogout()}>
        <Text style={styles.logoutText}>Logout</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0b0f17", padding: 20, gap: 14 },
  card: {
    backgroundColor: "#151d2b",
    borderWidth: 1,
    borderColor: "#263349",
    borderRadius: 12,
    padding: 16,
    gap: 8,
  },
  avatarRow: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 6 },
  avatar: { width: 70, height: 70, borderRadius: 35, borderWidth: 2, borderColor: "#38bdf8" },
  avatarPlaceholder: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: "#0c2d48",
    borderWidth: 2,
    borderColor: "#38bdf8",
    justifyContent: "center",
    alignItems: "center",
  },
  avatarInitial: { color: "#38bdf8", fontSize: 26, fontWeight: "800" },
  photoBtn: {
    backgroundColor: "#38bdf8",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 8,
  },
  photoBtnText: { color: "#0b0f17", fontWeight: "800", fontSize: 13 },
  name: { color: "#f8fafc", fontSize: 20, fontWeight: "800" },
  meta: { color: "#cbd5e1", fontSize: 14 },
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
