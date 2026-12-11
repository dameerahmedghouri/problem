import { evaluateTargetTiming } from "../../../src/utils/bookingTiming";
import { StatusPill } from "../../../src/ui/StatusPill";
import { CountdownBadge } from "../../../src/ui/CountdownBadge";
import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  Linking,
  Platform,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import {
  DispatchCommitmentInfo,
  fetchBookingDetail,
  fetchMyBookings,
  updateBookingStatus,
  postLiveWorkerLocation,
  updateBookingWarranty,
} from "../../../src/api/bookings";
import { WorkerDispatchCard } from "../../../src/components/WorkerDispatchCard";
import { MapboxPinMap } from "../../../src/components/MapboxPinMap";
import { getCurrentOrFallbackCoords } from "../../../src/lib/location";

const DECLINE_REASONS = [
  "Is waqt slots full hain",
  "Location radius se bahar hai",
  "Timing clash ho rahi hai",
  "Tools ya parts available nahi hain",
] as const;

export default function WorkerJobDetailScreen() {
  const { id: rawId } = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  const router = useRouter();
  const queryClient = useQueryClient();

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [showDispatchPicker, setShowDispatchPicker] = useState(false);
  const [showDeclinePicker, setShowDeclinePicker] = useState(false);
  const [declineReason, setDeclineReason] = useState<string>(DECLINE_REASONS[0]);
  const [warrantyRefuseText, setWarrantyRefuseText] = useState("");
  const [returnEtaMin, setReturnEtaMin] = useState<number>(60);

  const jobQuery = useQuery({
    queryKey: ["booking-detail", id],
    queryFn: () => fetchBookingDetail(id!),
    enabled: Boolean(id),
    refetchInterval: 5000,
  });

  const allBookingsQuery = useQuery({
    queryKey: ["bookings"],
    queryFn: fetchMyBookings,
  });

  const warrantyMutation = useMutation({
    mutationFn: (payload: { action: "commit_return" | "resolve" | "refuse"; reason?: string; returnEtaMinutes?: number }) =>
      updateBookingWarranty(id!, payload),
    onSuccess: async () => {
      setErrorMsg(null);
      setStatusNotice("Warranty claim status update ho gaya.");
      await queryClient.invalidateQueries({ queryKey: ["booking-detail", id] });
    },
    onError: (err) => {
      setErrorMsg(
        isAxiosError(err) ? err.response?.data?.message || "Warranty update failed" : "Error"
      );
    },
  });

  const actionMutation = useMutation({
    mutationFn: ({
      action,
      commitment,
      cancellationReason,
    }: {
      action: "accept" | "on_the_way" | "start" | "complete" | "cancel";
      commitment?: DispatchCommitmentInfo;
      cancellationReason?: string;
    }) => updateBookingStatus(id!, { action, commitment, cancellationReason }),
    onSuccess: async (_data, vars) => {
      setErrorMsg(null);
      setShowDispatchPicker(false);
      setShowDeclinePicker(false);
      setStatusNotice(`Job action "${vars.action.toUpperCase()}" mukammal ho gaya.`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["booking-detail", id] }),
        queryClient.invalidateQueries({ queryKey: ["worker-bookings"] }),
        queryClient.invalidateQueries({ queryKey: ["bookings"] }),
      ]);
    },
    onError: (err) => {
      setErrorMsg(
        isAxiosError(err) ? err.response?.data?.message || "Status update nahi ho saka" : "Error"
      );
    },
  });

  // Broadcast live GPS strictly while THIS single booking is ON_THE_WAY
  useEffect(() => {
    const currentStatus = jobQuery.data?.booking?.status;
    if (!id || currentStatus !== "ON_THE_WAY") return;
    let active = true;
    const pushGps = async () => {
      const coords = await getCurrentOrFallbackCoords();
      if (!active || !coords.isLiveGps) return;
      try {
        await postLiveWorkerLocation(id, { lat: coords.lat, lng: coords.lng });
      } catch {
        // ignore transient network error
      }
    };
    void pushGps();
    const timer = setInterval(() => void pushGps(), 8000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [id, jobQuery.data?.booking?.status]);

  if (jobQuery.isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#38bdf8" />
      </View>
    );
  }

  const payload = jobQuery.data;
  const job = payload?.booking;
  const customer = payload?.customer;

  if (!job) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>Job request nahi mili.</Text>
      </View>
    );
  }

  const custName = customer?.fullName || "Customer";
  const custAvatar = customer?.avatarUrl || "";
  const custPhone = customer?.phoneNumber || "Accept ke baad show hoga";

  const list = allBookingsQuery.data ?? [];
  const activeJobsCount = list.filter(
    (b) => b.status === "ACCEPTED" || b.status === "ON_THE_WAY" || b.status === "IN_PROGRESS"
  ).length;
  const completedJobsCount = list.filter((b) => b.status === "COMPLETED").length;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: 18, gap: 14, paddingBottom: 40 }}
    >
      <View style={styles.card}>
        <View style={styles.topRow}>
          <Text style={styles.badge}>CUSTOMER REQUEST</Text>
          <Text style={styles.statusTag}>{job.status}</Text>
        </View>
        <View style={styles.customerRow}>
          {custAvatar ? (
            <Image source={{ uri: custAvatar }} style={styles.avatar} />
          ) : (
            <View style={styles.avatarPlaceholder}>
              <Text style={styles.avatarInitial}>{custName.charAt(0).toUpperCase()}</Text>
            </View>
          )}
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={styles.title}>{custName}</Text>
            <Text style={styles.meta}>Phone: {custPhone}</Text>
          </View>
          {customer?.phoneNumber ? (
            <TouchableOpacity
              style={styles.callBtn}
              onPress={() => void Linking.openURL(`tel:${customer.phoneNumber}`)}
            >
              <Text style={styles.callBtnText}>Call</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        <Text style={styles.meta}>Address: {job.addressText}</Text>
        <Text style={styles.fee}>
          Mode: {job.serviceMode === "AT_SHOP" ? "At Shop (Walk-In)" : "At Home (On-Site)"} • Fee: PKR {job.quotedVisitFeePkr}
        </Text>
        {job.commitment?.label ? (
          <Text style={styles.commitment}>Commitment: {job.commitment.label}</Text>
        ) : null}
        <Text style={styles.desc}>{job.description}</Text>
      </View>

      {job.customerLocation?.coordinates?.length === 2 ? (
        <View style={styles.card}>
          <View style={styles.topRow}>
            <Text style={styles.pickerTitle}>Customer Location Pin</Text>
            <TouchableOpacity
              style={styles.mapLinkBtn}
              onPress={() => {
                const [cLng, cLat] = job.customerLocation!.coordinates;
                const url = Platform.select({
                  ios: `maps:0,0?q=${cLat},${cLng}`,
                  default: `https://www.google.com/maps/dir/?api=1&destination=${cLat},${cLng}`,
                });
                if (url) void Linking.openURL(url);
              }}
            >
              <Text style={styles.mapLinkText}>Navigate</Text>
            </TouchableOpacity>
          </View>
          <MapboxPinMap
            lat={job.customerLocation.coordinates[1]}
            lng={job.customerLocation.coordinates[0]}
            height={180}
            markers={[
              {
                id: "customer_pin",
                lat: job.customerLocation.coordinates[1],
                lng: job.customerLocation.coordinates[0],
                title: custName,
                avatarUrl: custAvatar,
              },
            ]}
          />
        </View>
      ) : null}

      {statusNotice ? <Text style={styles.success}>{statusNotice}</Text> : null}
      {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

      {job.status === "PENDING" ? (
        <View style={{ gap: 10 }}>
          {!showDispatchPicker ? (
            <TouchableOpacity
              style={styles.acceptBtn}
              onPress={() => {
                setShowDeclinePicker(false);
                setShowDispatchPicker(true);
              }}
              disabled={actionMutation.isPending}
            >
              <Text style={styles.acceptText}>Accept & Set Arrival Time</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.card}>
              <View style={styles.topRow}>
                <Text style={styles.pickerTitle}>Arrival Time & Slot Check</Text>
                <TouchableOpacity onPress={() => setShowDispatchPicker(false)}>
                  <Text style={styles.cancelLink}>Close</Text>
                </TouchableOpacity>
              </View>
              <WorkerDispatchCard
                completedJobs={completedJobsCount}
                activeJobsCount={activeJobsCount}
                onConfirmCommitment={(commitment) =>
                  actionMutation.mutate({ action: "accept", commitment })
                }
              />
            </View>
          )}

          {!showDeclinePicker ? (
            <TouchableOpacity
              style={styles.declineBtn}
              onPress={() => {
                setShowDispatchPicker(false);
                setShowDeclinePicker(true);
              }}
              disabled={actionMutation.isPending}
            >
              <Text style={styles.declineText}>Decline Request</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.card}>
              <Text style={styles.pickerTitle}>Decline Karne Ki Wajah</Text>
              <View style={{ gap: 8 }}>
                {DECLINE_REASONS.map((reason) => {
                  const active = declineReason === reason;
                  return (
                    <TouchableOpacity
                      key={reason}
                      style={[styles.reasonItem, active && styles.reasonItemActive]}
                      onPress={() => setDeclineReason(reason)}
                    >
                      <Text style={[styles.reasonText, active && styles.reasonTextActive]}>
                        {reason}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <View style={styles.rowGap}>
                <TouchableOpacity
                  style={styles.secondaryBtn}
                  onPress={() => setShowDeclinePicker(false)}
                >
                  <Text style={styles.secondaryText}>Wapas</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.confirmDeclineBtn}
                  onPress={() =>
                    actionMutation.mutate({
                      action: "cancel",
                      cancellationReason: declineReason,
                    })
                  }
                  disabled={actionMutation.isPending}
                >
                  <Text style={styles.declineText}>
                    {actionMutation.isPending ? "Saving..." : "Confirm Decline"}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      ) : null}

      {(() => {
        if (!job.commitment || !["ACCEPTED", "ON_THE_WAY"].includes(job.status)) return null;
        const targetIso =
          job.commitment.scheduledForIso ||
          new Date(
            new Date(job.updatedAt).getTime() +
              (job.commitment.etaMinutes ?? 30) * 60000
          ).toISOString();
        const timing = evaluateTargetTiming(targetIso);
        if (timing.status === "LATE") {
          return (
            <View style={styles.card}>
              <Text style={styles.errorText}>
                Late Alert: Aap committed arrival time se {timing.minutesRemainingOrLate} min late hain. Customer ko update dein ya jaldi arrive karein.
              </Text>
            </View>
          );
        }
        return <CountdownBadge targetIso={targetIso} prefix="Arrival Target" />;
      })()}

      {job.status === "ACCEPTED" ? (
        <View style={{ gap: 10 }}>
          <TouchableOpacity
            style={styles.acceptBtn}
            onPress={() => actionMutation.mutate({ action: "on_the_way" })}
            disabled={actionMutation.isPending}
          >
            <Text style={styles.acceptText}>Start Travel (On The Way)</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => actionMutation.mutate({ action: "start" })}
            disabled={actionMutation.isPending}
          >
            <Text style={styles.backText}>Start Work Directly</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {job.status === "ON_THE_WAY" ? (
        <TouchableOpacity
          style={styles.acceptBtn}
          onPress={() => actionMutation.mutate({ action: "start" })}
          disabled={actionMutation.isPending}
        >
          <Text style={styles.acceptText}>Arrived — Start Work</Text>
        </TouchableOpacity>
      ) : null}

      {job.status === "IN_PROGRESS" ? (
        <TouchableOpacity
          style={styles.completeBtn}
          onPress={() => actionMutation.mutate({ action: "complete" })}
          disabled={actionMutation.isPending}
        >
          <Text style={styles.acceptText}>Mark Job Completed</Text>
        </TouchableOpacity>
      ) : null}

      {job.status === "COMPLETED" && job.warrantyClaim && job.warrantyClaim.status !== "NONE" ? (
        <View style={styles.card}>
          <View style={styles.topRow}>
            <Text style={styles.pickerTitle}>Warranty Claim</Text>
            <Text style={styles.statusTag}>{job.warrantyClaim.status}</Text>
          </View>
          <Text style={styles.desc}>Customer Issue: {job.warrantyClaim.reason}</Text>
          {job.warrantyClaim.refusalReason ? (
            <Text style={styles.errorText}>Refusal Reason: {job.warrantyClaim.refusalReason}</Text>
          ) : null}
          {job.warrantyClaim.status === "OPEN" ? (
            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {[30, 60, 120].map((mins) => (
                  <TouchableOpacity
                    key={mins}
                    style={[{ flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: "center", backgroundColor: "#1e293b" }, returnEtaMin === mins && styles.completeBtn]}
                    onPress={() => setReturnEtaMin(mins)}
                  >
                    <Text style={styles.acceptText}>+{mins}m</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TouchableOpacity
                style={styles.acceptBtn}
                onPress={() =>
                  warrantyMutation.mutate({ action: "commit_return", returnEtaMinutes: returnEtaMin })
                }
                disabled={warrantyMutation.isPending}
              >
                <Text style={styles.acceptText}>Commit Return Visit (+{returnEtaMin}m)</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.completeBtn}
                onPress={() => warrantyMutation.mutate({ action: "resolve" })}
                disabled={warrantyMutation.isPending}
              >
                <Text style={styles.acceptText}>Accept & Mark Warranty Resolved</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.declineBtn}
                onPress={() =>
                  warrantyMutation.mutate({
                    action: "refuse",
                    reason: warrantyRefuseText || "Misuse or unrelated damage outside original repair scope",
                  })
                }
                disabled={warrantyMutation.isPending}
              >
                <Text style={styles.declineText}>Refuse Claim (Out of Scope)</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      ) : null}

      <TouchableOpacity
        style={styles.backBtn}
        onPress={() => router.replace("/(worker)" as never)}
      >
        <Text style={styles.backText}>Back to Jobs Queue</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#090d14" },
  center: { flex: 1, backgroundColor: "#090d14", justifyContent: "center", alignItems: "center" },
  card: {
    backgroundColor: "#111827",
    borderWidth: 1,
    borderColor: "#1f2937",
    borderRadius: 12,
    padding: 16,
    gap: 10,
  },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  callBtn: { backgroundColor: "#10b981", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  callBtnText: { color: "#090d14", fontWeight: "700", fontSize: 12 },
  mapLinkBtn: { backgroundColor: "#1f2937", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 7 },
  mapLinkText: { color: "#38bdf8", fontWeight: "600", fontSize: 12 },
  badge: { color: "#9ca3af", fontSize: 11, fontWeight: "700", letterSpacing: 0.6 },
  statusTag: {
    color: "#38bdf8",
    backgroundColor: "#0f2942",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    fontSize: 11,
    fontWeight: "700",
  },
  customerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: "#1f2937" },
  avatarPlaceholder: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "#1e293b",
    borderWidth: 1,
    borderColor: "#334155",
    justifyContent: "center",
    alignItems: "center",
  },
  avatarInitial: { color: "#f9fafb", fontSize: 20, fontWeight: "700" },
  title: { color: "#f9fafb", fontSize: 18, fontWeight: "700" },
  meta: { color: "#9ca3af", fontSize: 13 },
  fee: { color: "#e5e7eb", fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] },
  commitment: { color: "#10b981", fontSize: 12, fontWeight: "600" },
  desc: { color: "#d1d5db", fontSize: 14, lineHeight: 20, marginTop: 2 },
  pickerTitle: { color: "#f9fafb", fontSize: 14, fontWeight: "700" },
  cancelLink: { color: "#9ca3af", fontSize: 13, fontWeight: "600" },
  reasonItem: {
    backgroundColor: "#0d131f",
    borderWidth: 1,
    borderColor: "#1f2937",
    padding: 10,
    borderRadius: 8,
  },
  reasonItemActive: { borderColor: "#38bdf8", backgroundColor: "#0f2942" },
  reasonText: { color: "#9ca3af", fontSize: 13 },
  reasonTextActive: { color: "#f9fafb", fontWeight: "600" },
  rowGap: { flexDirection: "row", gap: 10, marginTop: 4 },
  secondaryBtn: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: "#1f2937",
    justifyContent: "center",
  },
  secondaryText: { color: "#e5e7eb", fontSize: 13, fontWeight: "600" },
  confirmDeclineBtn: {
    flex: 1,
    backgroundColor: "#7f1d1d",
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: "center",
  },
  acceptBtn: {
    backgroundColor: "#38bdf8",
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: "center",
  },
  completeBtn: {
    backgroundColor: "#10b981",
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: "center",
  },
  acceptText: { color: "#090d14", fontSize: 15, fontWeight: "700" },
  declineBtn: {
    backgroundColor: "#2d1215",
    borderWidth: 1,
    borderColor: "#7f1d1d",
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: "center",
  },
  declineText: { color: "#fca5a5", fontSize: 14, fontWeight: "700" },
  backBtn: {
    backgroundColor: "#111827",
    borderWidth: 1,
    borderColor: "#374151",
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  backText: { color: "#e5e7eb", fontSize: 13, fontWeight: "600" },
  success: {
    backgroundColor: "#062e22",
    borderWidth: 1,
    borderColor: "#065f46",
    color: "#a7f3d0",
    padding: 12,
    borderRadius: 8,
    fontSize: 13,
  },
  errorText: {
    backgroundColor: "#2d1215",
    borderWidth: 1,
    borderColor: "#7f1d1d",
    color: "#fca5a5",
    padding: 12,
    borderRadius: 8,
    fontSize: 13,
  },
});
