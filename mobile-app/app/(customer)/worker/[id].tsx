import React from "react";
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { VideoView, useVideoPlayer } from "expo-video";
import { fetchWorkerById } from "../../../src/api/marketplace";
import { fetchWorkerReviews } from "../../../src/api/bookings";
import { PortfolioMediaItem } from "../../../src/lib/cloudinaryUpload";

function CustomerPortfolioVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });

  return <VideoView player={player} style={styles.portfolioMedia} contentFit="cover" />;
}

export default function WorkerDetailScreen() {
  const { id: rawId } = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  const router = useRouter();

  const workerQuery = useQuery({
    queryKey: ["worker", id],
    queryFn: () => fetchWorkerById(id!),
    enabled: Boolean(id),
  });

  const reviewsQuery = useQuery({
    queryKey: ["worker-reviews", id],
    queryFn: () => fetchWorkerReviews(id!),
    enabled: Boolean(id),
  });

  if (workerQuery.isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#38bdf8" />
      </View>
    );
  }

  const worker = workerQuery.data as any;
  if (!worker) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>
          {workerQuery.isError ? "Worker profile load nahi ho saka." : "Worker profile nahi mila."}
        </Text>
        <TouchableOpacity
          style={[styles.primaryBtn, { paddingHorizontal: 20, marginTop: 12 }]}
          onPress={() => void workerQuery.refetch()}
        >
          <Text style={styles.primaryBtnText}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const reviews = reviewsQuery.data ?? [];
  const portfolio: PortfolioMediaItem[] = worker.portfolioMedia ?? [];

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: 40 }}
    >
      <View style={styles.headerCard}>
        <View style={styles.topProfileRow}>
          {worker.avatarUrl ? (
            <Image source={{ uri: worker.avatarUrl }} style={styles.avatar} />
          ) : (
            <View style={styles.avatarPlaceholder}>
              <Text style={styles.avatarInitial}>
                {(worker.fullName?.[0] ?? "W").toUpperCase()}
              </Text>
            </View>
          )}
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={styles.name}>{worker.fullName}</Text>
            <Text style={styles.category}>
              {worker.category.replace("_", " ").toUpperCase()} • {worker.experienceYears} Yrs Exp
            </Text>
            {worker.isIdVerified ? (
              <Text style={styles.idBadge}>✓ CNIC / ID Verified</Text>
            ) : null}
            {worker.isPhoneVerified ? (
              <Text style={styles.verifiedBadge}>✓ Phone Verified</Text>
            ) : null}
          </View>
        </View>
      </View>

      <View style={styles.box}>
        <Text style={styles.rowText}>Area: {worker.areaName}</Text>
        <Text style={styles.rowText}>Visit Fee: PKR {worker.visitFeePkr}</Text>
        <Text style={styles.rowText}>Hourly Rate: PKR {worker.hourlyRatePkr}</Text>
        <Text style={styles.rowText}>Service Radius: {worker.serviceRadiusKm} km</Text>
        <Text style={styles.rowText}>
          Rating: ★ {worker.ratingAvg > 0 ? worker.ratingAvg.toFixed(1) : "New"} ({worker.totalReviews}{" "}
          reviews)
        </Text>
      </View>

      <Text style={styles.sectionTitle}>About Worker</Text>
      <Text style={styles.bio}>{worker.bio || "Experienced local technician."}</Text>

      <Text style={styles.sectionTitle}>Work Photos & Videos ({portfolio.length})</Text>
      {portfolio.length === 0 ? (
        <Text style={styles.emptyReview}>Worker ne abhi portfolio media upload nahi kiya.</Text>
      ) : (
        <View style={styles.portfolioGrid}>
          {portfolio.map((m, i) => (
            <View key={`${m.url}-${i}`} style={styles.portfolioCard}>
              {m.type === "video" ? (
                <CustomerPortfolioVideo uri={m.url} />
              ) : (
                <Image source={{ uri: m.url }} style={styles.portfolioMedia} />
              )}
              <Text style={styles.portfolioTag}>{m.type.toUpperCase()}</Text>
            </View>
          ))}
        </View>
      )}

      <TouchableOpacity
        style={styles.primaryBtn}
        onPress={() => router.push(`/(customer)/book/${worker.id}` as never)}
      >
        <Text style={styles.primaryBtnText}>Book This Worker</Text>
      </TouchableOpacity>

      <Text style={styles.sectionTitle}>Verified Customer Reviews ({reviews.length})</Text>
      {reviews.length === 0 ? (
        <Text style={styles.emptyReview}>Abhi tak koi review nahi hai.</Text>
      ) : (
        reviews.map((rev) => (
          <View key={rev._id} style={styles.reviewCard}>
            <View style={styles.reviewTop}>
              <Text style={styles.reviewerName}>{rev.customerId?.fullName ?? "Customer"}</Text>
              <Text style={styles.reviewStars}>{"★".repeat(rev.rating)}</Text>
            </View>
            {rev.comment ? <Text style={styles.reviewComment}>{rev.comment}</Text> : null}
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0b0f17" },
  center: { flex: 1, backgroundColor: "#0b0f17", justifyContent: "center", alignItems: "center" },
  headerCard: { gap: 4 },
  topProfileRow: { flexDirection: "row", gap: 14, alignItems: "center" },
  avatar: { width: 76, height: 76, borderRadius: 38, borderWidth: 2, borderColor: "#38bdf8" },
  avatarPlaceholder: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: "#0c2d48",
    borderWidth: 2,
    borderColor: "#38bdf8",
    justifyContent: "center",
    alignItems: "center",
  },
  avatarInitial: { color: "#38bdf8", fontSize: 28, fontWeight: "800" },
  name: { color: "#f8fafc", fontSize: 22, fontWeight: "800" },
  category: { color: "#38bdf8", fontSize: 13, fontWeight: "600" },
  idBadge: { color: "#fbbf24", fontSize: 12, fontWeight: "700" },
  verifiedBadge: { color: "#34d399", fontSize: 12, fontWeight: "700" },
  box: {
    backgroundColor: "#151d2b",
    borderWidth: 1,
    borderColor: "#263349",
    borderRadius: 12,
    padding: 14,
    gap: 8,
  },
  rowText: { color: "#e2e8f0", fontSize: 14 },
  sectionTitle: { color: "#f8fafc", fontSize: 16, fontWeight: "700", marginTop: 6 },
  bio: { color: "#94a3b8", fontSize: 14, lineHeight: 20 },
  errorText: { color: "#fca5a5", fontSize: 15 },
  portfolioGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  portfolioCard: {
    width: "48%",
    backgroundColor: "#151d2b",
    borderRadius: 10,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#263349",
  },
  portfolioMedia: { width: "100%", height: 130, backgroundColor: "#0d131f" },
  portfolioTag: { color: "#38bdf8", fontSize: 10, fontWeight: "800", padding: 6 },
  primaryBtn: {
    backgroundColor: "#38bdf8",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 6,
  },
  primaryBtnText: { color: "#0b0f17", fontSize: 16, fontWeight: "700" },
  emptyReview: { color: "#64748b", fontSize: 13 },
  reviewCard: {
    backgroundColor: "#151d2b",
    borderWidth: 1,
    borderColor: "#263349",
    borderRadius: 10,
    padding: 12,
    gap: 6,
  },
  reviewTop: { flexDirection: "row", justifyContent: "space-between" },
  reviewerName: { color: "#e2e8f0", fontWeight: "700", fontSize: 13 },
  reviewStars: { color: "#fbbf24", fontSize: 13, fontWeight: "700" },
  reviewComment: { color: "#94a3b8", fontSize: 13 },
});
