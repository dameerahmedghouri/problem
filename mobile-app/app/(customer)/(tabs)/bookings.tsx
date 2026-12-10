import React from "react";
import {
  View,
  Text,
  Image,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { fetchMyBookings, BookingItem } from "../../../src/api/bookings";
import { useSession } from "../../../src/store/session";

export default function CustomerBookingsScreen() {
  const router = useRouter();
  const user = useSession((s) => s.user);
  const bookingsQuery = useQuery({
    queryKey: ["bookings", user?.id],
    queryFn: fetchMyBookings,
    enabled: Boolean(user?.id),
    staleTime: 0,
    refetchInterval: 5000,
  });

  if (bookingsQuery.isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#38bdf8" />
      </View>
    );
  }

  const list = bookingsQuery.data ?? [];

  return (
    <View style={styles.container}>
      <FlatList
        data={list}
        keyExtractor={(item) => item._id}
        contentContainerStyle={{ padding: 16, gap: 12, flexGrow: 1 }}
        onRefresh={() => void bookingsQuery.refetch()}
        refreshing={bookingsQuery.isRefetching}
        ListEmptyComponent={
          <View style={styles.center}>
            <Text style={styles.emptyText}>Abhi tak koi booking nahi hui.</Text>
            <TouchableOpacity
              style={styles.exploreBtn}
              onPress={() => router.replace("/(customer)" as never)}
            >
              <Text style={styles.exploreBtnText}>Explore Workers</Text>
            </TouchableOpacity>
          </View>
        }
        renderItem={({ item }: { item: BookingItem }) => {
          const workerObj = typeof item.workerUserId === "object" ? item.workerUserId : null;
          const workerName = workerObj?.fullName || "Assigned Worker";
          const workerAvatar = workerObj?.avatarUrl || "";
          return (
            <TouchableOpacity
              style={styles.card}
              onPress={() => router.push(`/(customer)/booking/${item._id}` as never)}
            >
              <View style={styles.topRow}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
                  {workerAvatar ? (
                    <Image source={{ uri: workerAvatar }} style={styles.avatar} />
                  ) : (
                    <View style={styles.avatarPlaceholder}>
                      <Text style={styles.avatarInitial}>{workerName.charAt(0).toUpperCase()}</Text>
                    </View>
                  )}
                  <Text style={styles.workerName}>{workerName}</Text>
                </View>
                <Text style={styles.statusBadge}>{item.status}</Text>
              </View>
              <Text style={styles.desc} numberOfLines={2}>
                {item.description}
              </Text>
              <Text style={styles.meta}>
                Address: {item.addressText} • Fee: PKR {item.quotedVisitFeePkr}
              </Text>
            </TouchableOpacity>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0b0f17" },
  center: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24, gap: 12 },
  emptyText: { color: "#94a3b8", fontSize: 15 },
  exploreBtn: {
    backgroundColor: "#38bdf8",
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  exploreBtnText: { color: "#0b0f17", fontWeight: "800", fontSize: 14 },
  card: {
    backgroundColor: "#151d2b",
    borderWidth: 1,
    borderColor: "#263349",
    borderRadius: 12,
    padding: 14,
    gap: 6,
  },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  avatar: { width: 38, height: 38, borderRadius: 19, borderWidth: 1.5, borderColor: "#38bdf8" },
  avatarPlaceholder: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#0c2d48",
    borderWidth: 1.5,
    borderColor: "#38bdf8",
    justifyContent: "center",
    alignItems: "center",
  },
  avatarInitial: { color: "#38bdf8", fontSize: 15, fontWeight: "800" },
  workerName: { color: "#f8fafc", fontSize: 16, fontWeight: "700" },
  statusBadge: {
    color: "#38bdf8",
    backgroundColor: "#0c2d48",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    fontSize: 11,
    fontWeight: "800",
  },
  desc: { color: "#cbd5e1", fontSize: 13 },
  meta: { color: "#94a3b8", fontSize: 12 },
});
