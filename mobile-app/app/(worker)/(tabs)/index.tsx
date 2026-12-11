import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  Image,
  FlatList,
  TouchableOpacity,
  Modal,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { fetchMyWorkerProfile, toggleWorkerAvailability } from "../../../src/api/worker";
import {
  BookingItem,
  DispatchCommitmentInfo,
  fetchMyBookings,
  updateBookingStatus,
} from "../../../src/api/bookings";
import { useSession } from "../../../src/store/session";
import { logoutOnServer } from "../../../src/api/auth";
import { tokenStorage } from "../../../src/lib/secureStorage";
import { WorkerDispatchCard } from "../../../src/components/WorkerDispatchCard";
import { getWorkerMaxSlots } from "../../../src/config/rules.config";

export default function WorkerDashboardScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const user = useSession((s) => s.user);
  const signOut = useSession((s) => s.signOut);

  const [actionError, setActionError] = useState<string | null>(null);
  const [acceptTargetId, setAcceptTargetId] = useState<string | null>(null);
  const [autoRedirected, setAutoRedirected] = useState(false);
  const [queueFilter, setQueueFilter] = useState<"ACTIVE" | "HISTORY">("ACTIVE");
  const [workerBucket, setWorkerBucket] = useState<"ACTIVE" | "HISTORY">("ACTIVE");

  const profileQuery = useQuery({
    queryKey: ["worker-profile", user?.id],
    queryFn: fetchMyWorkerProfile,
    enabled: Boolean(user?.id),
    staleTime: 0,
  });

  const bookingsQuery = useQuery({
    queryKey: ["bookings", user?.id],
    queryFn: fetchMyBookings,
    enabled: Boolean(user?.id),
    staleTime: 15000,
  });

  const profile = profileQuery.data;

  // Auto-redirect newly registered worker to onboarding so profile loads immediately
  useEffect(() => {
    if (profileQuery.isLoading || autoRedirected) return;
    if (!profile || !profile.isOnboardingComplete) {
      setAutoRedirected(true);
      router.replace("/(worker)/onboarding");
    }
  }, [profileQuery.isLoading, profile, autoRedirected, router]);

  const availMutation = useMutation({
    mutationFn: (nextVal: boolean) => toggleWorkerAvailability(nextVal),
    onSuccess: async () => {
      setActionError(null);
      await queryClient.invalidateQueries({ queryKey: ["worker-profile"] });
    },
    onError: (err) => {
      setActionError(
        isAxiosError(err) ? err.response?.data?.message || "Availability update nahi ho saki" : "Error"
      );
    },
  });

  const actionMutation = useMutation({
    mutationFn: ({
      bookingId,
      action,
      commitment,
    }: {
      bookingId: string;
      action: "accept" | "on_the_way" | "start" | "complete" | "cancel";
      commitment?: DispatchCommitmentInfo;
    }) => updateBookingStatus(bookingId, { action, commitment }),
    onSuccess: async (_data, vars) => {
      setActionError(null);
      setAcceptTargetId(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["bookings"] }),
        queryClient.invalidateQueries({ queryKey: ["booking-detail", vars.bookingId] }),
      ]);
    },
    onError: (err) => {
      setActionError(
        isAxiosError(err) ? err.response?.data?.message || "Booking status update nahi ho saka" : "Error"
      );
    },
  });

  async function handleLogout() {
    const refresh = await tokenStorage.getRefreshToken();
    await signOut(() => logoutOnServer(refresh));
  }

  if (profileQuery.isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#38bdf8" />
        <Text style={styles.loadingText}>Worker profile load ho raha hai...</Text>
      </View>
    );
  }

  const bookings = bookingsQuery.data ?? [];
  const activeJobsCount = bookings.filter(
    (b) => b.status === "ACCEPTED" || b.status === "ON_THE_WAY" || b.status === "IN_PROGRESS"
  ).length;
  const completedJobsCount =
    bookings.filter((b) => b.status === "COMPLETED").length || (profile?.totalReviews ?? 0);
  const slotInfo = getWorkerMaxSlots(completedJobsCount, 100, 0);

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{user?.fullName ?? "Worker"}</Text>
          <Text style={styles.sub}>
            {profile?.isOnboardingComplete
              ? `${profile.category.replace("_", " ").toUpperCase()} • ${profile.areaName} • ★ ${
                  profile.ratingAvg > 0 ? profile.ratingAvg.toFixed(1) : "New"
                }`
              : "Setup required"}
          </Text>
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <TouchableOpacity
            style={styles.editBtn}
            onPress={() => router.push("/(worker)/onboarding")}
          >
            <Text style={styles.editText}>Rates & Bio</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
            <Text style={styles.logoutText}>Logout</Text>
          </TouchableOpacity>
        </View>
      </View>

      {profile?.isOnboardingComplete ? (
        <View style={styles.statusStrip}>
          <View style={{ flex: 1 }}>
            <Text style={styles.statusTitle}>
              {profile.isAvailable ? "Online — Receiving Jobs" : "Offline — Paused"}
            </Text>
            <Text style={styles.statusMeta}>
              Slots: {activeJobsCount}/{slotInfo.maxSlots} ({slotInfo.tier})
            </Text>
          </View>
          <TouchableOpacity
            style={[
              styles.availBtn,
              profile.isAvailable ? styles.availBtnOnline : styles.availBtnOffline,
            ]}
            onPress={() => availMutation.mutate(!profile.isAvailable)}
            disabled={availMutation.isPending}
          >
            <Text style={styles.availBtnText}>
              {profile.isAvailable ? "Go Offline" : "Go Online"}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {(() => {
        const activeJobsCount = bookings.filter((b) =>
          ["ACCEPTED", "ON_THE_WAY", "IN_PROGRESS"].includes(b.status)
        ).length;
        const completedJobsCount = bookings.filter((b) => b.status === "COMPLETED").length;
        const maxSlots = getWorkerMaxSlots(completedJobsCount).maxSlots;
        const openWarrantyCount = bookings.filter(
          (b) => b.status === "COMPLETED" && b.warrantyClaim?.status === "OPEN"
        ).length;

        return (
          <View style={styles.summaryGrid}>
            <View style={styles.summaryTile}>
              <Text style={styles.summaryValue}>
                {activeJobsCount}/{maxSlots}
              </Text>
              <Text style={styles.summaryLabel}>Active Slots</Text>
            </View>
            <View style={styles.summaryTile}>
              <Text style={[styles.summaryValue, { color: "#22c55e" }]}>
                {completedJobsCount}
              </Text>
              <Text style={styles.summaryLabel}>Completed</Text>
            </View>
            <View style={styles.summaryTile}>
              <Text
                style={[
                  styles.summaryValue,
                  { color: openWarrantyCount > 0 ? "#f59e0b" : "#94a3b8" },
                ]}
              >
                {openWarrantyCount}
              </Text>
              <Text style={styles.summaryLabel}>Open Claims</Text>
            </View>
          </View>
        );
      })()}

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Jobs Queue</Text>
        <View style={styles.filterRow}>
          <TouchableOpacity
            style={[styles.filterChip, queueFilter === "ACTIVE" && styles.filterChipActive]}
            onPress={() => setQueueFilter("ACTIVE")}
          >
            <Text style={[styles.filterText, queueFilter === "ACTIVE" && styles.filterTextActive]}>
              Active ({bookings.filter((b) => !["COMPLETED", "CANCELLED", "REJECTED"].includes(b.status)).length})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.filterChip, queueFilter === "HISTORY" && styles.filterChipActive]}
            onPress={() => setQueueFilter("HISTORY")}
          >
            <Text style={[styles.filterText, queueFilter === "HISTORY" && styles.filterTextActive]}>
              History ({bookings.filter((b) => ["COMPLETED", "CANCELLED", "REJECTED"].includes(b.status)).length})
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {actionError ? <Text style={styles.errorBanner}>{actionError}</Text> : null}

      <FlatList
        data={bookings.filter((b) => {
          const isHistory = ["COMPLETED", "CANCELLED", "REJECTED"].includes(b.status);
          return queueFilter === "ACTIVE" ? !isHistory : isHistory;
        })}
        keyExtractor={(b) => b._id}
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }}
        refreshControl={
          <RefreshControl
            refreshing={bookingsQuery.isRefetching}
            onRefresh={() => {
              void profileQuery.refetch();
              void bookingsQuery.refetch();
            }}
            tintColor="#38bdf8"
          />
        }
        renderItem={({ item }: { item: BookingItem }) => {
          const customerObj = typeof item.customerId === "object" ? item.customerId : null;
          const custName = customerObj?.fullName || "Customer";
          const custAvatar = customerObj?.avatarUrl || "";
          return (
            <View style={styles.jobCard}>
              <View style={styles.customerRow}>
                {custAvatar ? (
                  <Image source={{ uri: custAvatar }} style={styles.custAvatar} />
                ) : (
                  <View style={styles.custAvatarPlaceholder}>
                    <Text style={styles.custAvatarInitial}>{custName.charAt(0).toUpperCase()}</Text>
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.custName}>{custName}</Text>
                  <Text style={styles.jobTitle} numberOfLines={2}>
                    {item.description}
                  </Text>
                </View>
                <View style={styles.statusBadge}>
                  <Text style={styles.jobStatus}>{item.status}</Text>
                </View>
              </View>

              <View style={styles.metaBlock}>
                <Text style={styles.jobMeta}>{item.addressText}</Text>
                <Text style={styles.jobFee}>Visit Fee: PKR {item.quotedVisitFeePkr}</Text>
              </View>

              <View style={styles.btnRow}>
                <TouchableOpacity
                  style={styles.detailBtn}
                  onPress={() => router.push(`/(worker)/booking/${item._id}` as never)}
                >
                  <Text style={styles.detailBtnText}>Open Job</Text>
                </TouchableOpacity>

                {item.status === "PENDING" ? (
                  <>
                    <TouchableOpacity
                      style={styles.acceptBtn}
                      onPress={() => setAcceptTargetId(item._id)}
                      disabled={actionMutation.isPending}
                    >
                      <Text style={styles.darkBtnText}>Accept & Set Time</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.rejectBtn}
                      onPress={() =>
                        actionMutation.mutate({ bookingId: item._id, action: "cancel" })
                      }
                      disabled={actionMutation.isPending}
                    >
                      <Text style={styles.lightBtnText}>Decline</Text>
                    </TouchableOpacity>
                  </>
                ) : null}

                {item.status === "ACCEPTED" ? (
                  <>
                    <TouchableOpacity
                      style={styles.acceptBtn}
                      onPress={() =>
                        actionMutation.mutate({ bookingId: item._id, action: "on_the_way" })
                      }
                      disabled={actionMutation.isPending}
                    >
                      <Text style={styles.darkBtnText}>On The Way</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.detailBtn}
                      onPress={() =>
                        actionMutation.mutate({ bookingId: item._id, action: "start" })
                      }
                      disabled={actionMutation.isPending}
                    >
                      <Text style={styles.detailBtnText}>Start Work</Text>
                    </TouchableOpacity>
                  </>
                ) : null}

                {item.status === "ON_THE_WAY" ? (
                  <TouchableOpacity
                    style={styles.acceptBtn}
                    onPress={() =>
                      actionMutation.mutate({ bookingId: item._id, action: "start" })
                    }
                    disabled={actionMutation.isPending}
                  >
                    <Text style={styles.darkBtnText}>Start Work</Text>
                  </TouchableOpacity>
                ) : null}

                {item.status === "IN_PROGRESS" ? (
                  <TouchableOpacity
                    style={styles.completeBtn}
                    onPress={() =>
                      actionMutation.mutate({ bookingId: item._id, action: "complete" })
                    }
                    disabled={actionMutation.isPending}
                  >
                    <Text style={styles.darkBtnText}>Mark Completed</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>Abhi koi active request nahi</Text>
            <Text style={styles.empty}>
              Online rahein — Nawabshah mein aap ke radius ke andar bookings yahan nazar aayengi.
            </Text>
          </View>
        }
      />

      <Modal
        visible={Boolean(acceptTargetId)}
        transparent
        animationType="slide"
        onRequestClose={() => setAcceptTargetId(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Arrival Time Commit Karein</Text>
              <TouchableOpacity onPress={() => setAcceptTargetId(null)}>
                <Text style={styles.modalClose}>Close</Text>
              </TouchableOpacity>
            </View>
            <WorkerDispatchCard
              completedJobs={completedJobsCount}
              activeJobsCount={activeJobsCount}
              onConfirmCommitment={(commitment) => {
                if (!acceptTargetId) return;
                actionMutation.mutate({
                  bookingId: acceptTargetId,
                  action: "accept",
                  commitment,
                });
              }}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#090d14" },
  center: {
    flex: 1,
    backgroundColor: "#090d14",
    justifyContent: "center",
    alignItems: "center",
    gap: 10,
  },
  loadingText: { color: "#94a3b8", fontSize: 13 },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: "#0d131f",
    borderBottomWidth: 1,
    borderBottomColor: "#1f2937",
  },
  name: { color: "#f9fafb", fontSize: 17, fontWeight: "700" },
  sub: { color: "#9ca3af", fontSize: 12, marginTop: 2 },
  editBtn: {
    backgroundColor: "#111827",
    borderWidth: 1,
    borderColor: "#374151",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  editText: { color: "#e5e7eb", fontSize: 12, fontWeight: "600" },
  logoutBtn: {
    backgroundColor: "#1f1315",
    borderWidth: 1,
    borderColor: "#4c1d24",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  logoutText: { color: "#fca5a5", fontSize: 12, fontWeight: "600" },
  statusStrip: {
    marginHorizontal: 16,
    marginTop: 14,
    backgroundColor: "#111827",
    borderWidth: 1,
    borderColor: "#1f2937",
    borderRadius: 10,
    padding: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  statusTitle: { color: "#f9fafb", fontWeight: "700", fontSize: 14 },
  statusMeta: {
    color: "#38bdf8",
    fontSize: 12,
    fontWeight: "600",
    marginTop: 2,
    fontVariant: ["tabular-nums"],
  },
  availBtn: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 8 },
  availBtnOnline: { backgroundColor: "#10b981" },
  availBtnOffline: { backgroundColor: "#374151" },
  availBtnText: { color: "#090d14", fontWeight: "800", fontSize: 12 },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    marginTop: 16,
  },
  sectionTitle: { color: "#f3f4f6", fontSize: 15, fontWeight: "700" },
  sectionCount: { color: "#6b7280", fontSize: 12, fontVariant: ["tabular-nums"] },
  jobCard: {
    backgroundColor: "#111827",
    borderWidth: 1,
    borderColor: "#1f2937",
    borderRadius: 12,
    padding: 14,
    gap: 10,
  },
  customerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  custAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#1f2937" },
  custAvatarPlaceholder: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#1e293b",
    borderWidth: 1,
    borderColor: "#334155",
    justifyContent: "center",
    alignItems: "center",
  },
  custAvatarInitial: { color: "#e2e8f0", fontSize: 15, fontWeight: "700" },
  custName: { color: "#9ca3af", fontSize: 12, fontWeight: "600" },
  jobTitle: { color: "#f9fafb", fontSize: 14, fontWeight: "700", marginTop: 1 },
  statusBadge: {
    backgroundColor: "#1e293b",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  jobStatus: { color: "#38bdf8", fontSize: 11, fontWeight: "700" },
  metaBlock: {
    backgroundColor: "#0d131f",
    borderRadius: 8,
    padding: 10,
    gap: 4,
  },
  jobMeta: { color: "#9ca3af", fontSize: 12 },
  jobFee: { color: "#e5e7eb", fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] },
  errorBanner: {
    marginHorizontal: 16,
    marginTop: 10,
    backgroundColor: "#2d1215",
    borderWidth: 1,
    borderColor: "#7f1d1d",
    color: "#fca5a5",
    padding: 10,
    borderRadius: 8,
    fontSize: 12,
  },
  btnRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  detailBtn: {
    backgroundColor: "#1f2937",
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 8,
  },
  detailBtnText: { color: "#e5e7eb", fontWeight: "600", fontSize: 12 },
  acceptBtn: { backgroundColor: "#38bdf8", paddingHorizontal: 14, paddingVertical: 9, borderRadius: 8 },
  rejectBtn: {
    backgroundColor: "#2d1215",
    borderWidth: 1,
    borderColor: "#7f1d1d",
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 8,
  },
  completeBtn: { backgroundColor: "#10b981", paddingHorizontal: 14, paddingVertical: 9, borderRadius: 8 },
  darkBtnText: { color: "#090d14", fontWeight: "700", fontSize: 12 },
  lightBtnText: { color: "#fca5a5", fontWeight: "700", fontSize: 12 },
  summaryGrid: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 16,
    marginTop: 10,
  },
  summaryTile: {
    flex: 1,
    backgroundColor: "#111827",
    borderWidth: 1,
    borderColor: "#1f2937",
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 10,
    alignItems: "center",
    gap: 2,
  },
  summaryValue: {
    color: "#38bdf8",
    fontSize: 17,
    fontWeight: "800",
  },
  summaryLabel: {
    color: "#94a3b8",
    fontSize: 11,
    fontWeight: "600",
  },
  filterRow: {
    flexDirection: "row",
    gap: 6,
  },
  filterChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: "#111827",
    borderWidth: 1,
    borderColor: "#1f2937",
  },
  filterChipActive: {
    backgroundColor: "#0c2d48",
    borderColor: "#38bdf8",
  },
  filterText: {
    color: "#94a3b8",
    fontSize: 11,
    fontWeight: "700",
  },
  filterTextActive: {
    color: "#38bdf8",
  },
  emptyBox: {
    backgroundColor: "#111827",
    borderWidth: 1,
    borderColor: "#1f2937",
    borderRadius: 12,
    padding: 20,
    alignItems: "center",
    marginTop: 12,
    gap: 6,
  },
  emptyTitle: { color: "#f3f4f6", fontSize: 14, fontWeight: "700" },
  empty: { color: "#9ca3af", textAlign: "center", fontSize: 12, lineHeight: 18 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.75)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    backgroundColor: "#0d131f",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderTopWidth: 1,
    borderColor: "#1f2937",
    padding: 16,
    gap: 12,
    maxHeight: "88%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  modalTitle: { color: "#f9fafb", fontSize: 16, fontWeight: "700" },
  modalClose: { color: "#9ca3af", fontSize: 13, fontWeight: "600", padding: 4 },
});
