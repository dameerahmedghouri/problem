import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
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
  fetchBookingDetail,
  submitBookingReview,
  updateBookingStatus,
  updateBookingWarranty,
} from "../../../src/api/bookings";
import { WarrantyTrackerCard } from "../../../src/components/WarrantyTrackerCard";
import { MapboxPinMap } from "../../../src/components/MapboxPinMap";
import { APP_RULES } from "../../../src/config/rules.config";
import { evaluateTargetTiming } from "../../../src/utils/bookingTiming";
import { useLiveLocation } from "../../../src/realtime/useLiveLocation";
import { StatusPill } from "../../../src/ui/StatusPill";
import { CountdownBadge } from "../../../src/ui/CountdownBadge";

const STEPS = ["PENDING", "ACCEPTED", "ON_THE_WAY", "IN_PROGRESS", "COMPLETED"] as const;

const CANCEL_REASONS = [
  "Schedule change ho gaya",
  "Worker aane mein der ho rahi hai",
  "Masla khud hal ho gaya",
  "Address ya kaam ki detail galat thi",
] as const;

export default function CustomerBookingDetailScreen() {
  const { id: rawId } = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  const router = useRouter();
  const queryClient = useQueryClient();

  const bookingQuery = useQuery({
    queryKey: ["booking-detail", id],
    queryFn: () => fetchBookingDetail(id!),
    enabled: Boolean(id),
  });

  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [cancelReason, setCancelReason] = useState<string>(CANCEL_REASONS[0]);
  const [showCancelPicker, setShowCancelPicker] = useState(false);
  const [claimsUsed, setClaimsUsed] = useState(0);
  const [hasOpenClaim, setHasOpenClaim] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const warrantyMutation = useMutation({
    mutationFn: (payload: { action: "claim" | "resolve" | "refuse"; reason?: string }) =>
      updateBookingWarranty(id!, payload),
    onSuccess: async () => {
      setErrorMsg(null);
      await queryClient.invalidateQueries({ queryKey: ["booking-detail", id] });
    },
    onError: (err) => {
      setErrorMsg(
        isAxiosError(err) ? err.response?.data?.message || "Warranty update failed" : "Error"
      );
    },
  });

  const noShowMutation = useMutation({
    mutationFn: () =>
      updateBookingStatus(id!, {
        action: "cancel",
        noShowReported: true,
        cancellationReason: "Worker did not arrive within committed ETA (+15m grace)",
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["booking-detail", id] }),
        queryClient.invalidateQueries({ queryKey: ["bookings"] }),
      ]);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (reason: string) =>
      updateBookingStatus(id!, { action: "cancel", cancellationReason: reason }),
    onSuccess: async () => {
      setErrorMsg(null);
      setShowCancelPicker(false);
      setFeedbackMsg("Booking cancel kar di gayi hai.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["booking-detail", id] }),
        queryClient.invalidateQueries({ queryKey: ["bookings"] }),
      ]);
    },
    onError: (err) => {
      setErrorMsg(
        isAxiosError(err) ? err.response?.data?.message || "Cancel nahi ho saka" : "Error"
      );
    },
  });

  const reviewMutation = useMutation({
    mutationFn: () => submitBookingReview({ bookingId: id!, rating, comment }),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedbackMsg("Shukriya! Aapka review save ho gaya.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["booking-detail", id] }),
        queryClient.invalidateQueries({ queryKey: ["bookings"] }),
        queryClient.invalidateQueries({ queryKey: ["nearby-workers"] }),
      ]);
    },
    onError: (err) => {
      setErrorMsg(
        isAxiosError(err) ? err.response?.data?.message || "Review submit nahi ho saka" : "Error"
      );
    },
  });

  if (bookingQuery.isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#38bdf8" />
      </View>
    );
  }

  const payload = bookingQuery.data;
  const booking = payload?.booking;
  const worker = payload?.worker;

  if (!booking) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>Booking nahi mili.</Text>
      </View>
    );
  }

  const activeIdx = STEPS.indexOf(booking.status as (typeof STEPS)[number]);
  const canCancel = booking.status === "PENDING" || booking.status === "ACCEPTED";
  const canReview = booking.status === "COMPLETED" && !booking.isReviewed;

  const warrantyHours = APP_RULES.warranty.optionsHours.includes(24) ? 24 : (APP_RULES.warranty.optionsHours[0] ?? 0);
  const warrantyExpiresAt =
    booking.status === "COMPLETED" && warrantyHours > 0
      ? new Date(
          new Date(booking.updatedAt).getTime() + warrantyHours * 60 * 60 * 1000
        ).toISOString()
      : null;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: 18, gap: 14, paddingBottom: 40 }}
    >
      <View style={styles.card}>
        <View style={styles.topMetaRow}>
          <StatusPill status={booking.status} />
          <Text style={styles.feeText}>
            {booking.serviceMode === "AT_SHOP" ? "AT SHOP" : "AT HOME"} • PKR {booking.quotedVisitFeePkr}
          </Text>
        </View>
        <Text style={styles.workerName}>{worker?.fullName ?? "Assigned Worker"}</Text>
        {worker?.phoneNumber ? (
          <View style={styles.contactActionRow}>
            <Text style={styles.meta}>Phone: {worker.phoneNumber}</Text>
            <TouchableOpacity
              style={styles.callBtn}
              onPress={() => void Linking.openURL(`tel:${worker.phoneNumber}`)}
            >
              <Text style={styles.callBtnText}>Call Now</Text>
            </TouchableOpacity>
          </View>
        ) : booking.status === "PENDING" ? (
          <Text style={styles.meta}>Phone & Live Map: Worker ke accept karne ke baad khulenge</Text>
        ) : null}
        <Text style={styles.meta}>Address: {booking.addressText}</Text>
        {booking.commitment?.label ? (
          <Text style={styles.commitmentText}>Commitment: {booking.commitment.label}</Text>
        ) : null}
        {(() => {
          if (!booking.commitment || !["ACCEPTED", "ON_THE_WAY"].includes(booking.status)) return null;
          const targetIso =
            booking.commitment.scheduledForIso ||
            new Date(
              new Date(booking.updatedAt).getTime() +
                (booking.commitment.etaMinutes ?? 30) * 60000
            ).toISOString();
          const timing = evaluateTargetTiming(targetIso);
          if (timing.status === "LATE") {
            return (
              <View style={{ gap: 8, marginTop: 6 }}>
                <Text style={styles.errorText}>
                  Worker committed time se {timing.minutesRemainingOrLate} min late hai. Aap wait kar sakte hain ya booking cancel kar sakte hain.
                </Text>
                <TouchableOpacity
                  style={styles.mapLinkBtn}
                  onPress={() =>
                    setFeedbackMsg(
                      "Aap ne worker ke liye wait karna choose kiya hai — live location track hoti rahegi."
                    )
                  }
                >
                  <Text style={styles.mapLinkText}>Wait for Worker</Text>
                </TouchableOpacity>
              </View>
            );
          }
          return <CountdownBadge targetIso={targetIso} prefix="Worker Arrival" />;
        })()}
        <Text style={styles.desc}>{booking.description}</Text>
      </View>

      {((booking.status === "ON_THE_WAY" && realtimeWorkerLoc) ||
        (worker?.location?.coordinates?.length === 2 &&
          (booking.status === "ACCEPTED" || booking.status === "IN_PROGRESS"))) ? (
        <View style={styles.card}>
          <View style={styles.topMetaRow}>
            <Text style={styles.reviewTitle}>
            {booking.status === "ON_THE_WAY" && realtimeWorkerLoc
              ? "Live Worker Location (En Route)"
              : `Worker Location (${worker?.areaName || "Area"})`}
          </Text>
            <TouchableOpacity
              style={styles.mapLinkBtn}
              onPress={() => {
                const wLat =
                  booking.status === "ON_THE_WAY" && realtimeWorkerLoc
                    ? realtimeWorkerLoc.lat
                    : worker?.location?.coordinates[1];
                const wLng =
                  booking.status === "ON_THE_WAY" && realtimeWorkerLoc
                    ? realtimeWorkerLoc.lng
                    : worker?.location?.coordinates[0];
                if (typeof wLat !== "number" || typeof wLng !== "number") return;
                const url = Platform.select({
                  ios: `maps:0,0?q=${wLat},${wLng}`,
                  default: `https://www.google.com/maps/search/?api=1&query=${wLat},${wLng}`,
                });
                if (url) void Linking.openURL(url);
              }}
            >
              <Text style={styles.mapLinkText}>Open in Maps</Text>
            </TouchableOpacity>
          </View>
          <MapboxPinMap
            lat={
              booking.status === "ON_THE_WAY" && realtimeWorkerLoc
                ? realtimeWorkerLoc.lat
                : worker!.location!.coordinates[1]
            }
            lng={
              booking.status === "ON_THE_WAY" && realtimeWorkerLoc
                ? realtimeWorkerLoc.lng
                : worker!.location!.coordinates[0]
            }
            height={180}
            markers={[
              {
                id: worker?.id ?? "worker_pin",
                lat:
                  booking.status === "ON_THE_WAY" && realtimeWorkerLoc
                    ? realtimeWorkerLoc.lat
                    : worker!.location!.coordinates[1],
                lng:
                  booking.status === "ON_THE_WAY" && realtimeWorkerLoc
                    ? realtimeWorkerLoc.lng
                    : worker!.location!.coordinates[0],
                title: worker?.fullName ?? "Worker",
                avatarUrl: worker?.avatarUrl,
              },
            ]}
          />
        </View>
      ) : null}

      {activeIdx >= 0 ? (
        <View style={styles.stepRow}>
          {STEPS.map((step, idx) => {
            const done = idx <= activeIdx;
            return (
              <View key={step} style={[styles.stepPill, done && styles.stepPillDone]}>
                <Text style={[styles.stepText, done && styles.stepTextDone]}>
                  {step.replace("_", " ")}
                </Text>
              </View>
            );
          })}
        </View>
      ) : null}

      {booking.status === "COMPLETED" && booking.warrantyClaim?.returnScheduledAt ? (
        <View style={styles.card}>
          <Text style={{ color: "#f8fafc", fontSize: 15, fontWeight: "700" }}>Warranty Return Visit Schedule</Text>
          <Text style={styles.meta}>
            Worker Return Time: {new Date(booking.warrantyClaim.returnScheduledAt).toLocaleTimeString()}
          </Text>
          {Date.now() > new Date(booking.warrantyClaim.returnScheduledAt).getTime() && booking.warrantyClaim.status === "OPEN" ? (
            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={async () => {
                await updateBookingWarranty(booking._id, { action: "report_late" });
                setFeedbackMsg("Late warranty visit report record ho gayi.");
                await queryClient.invalidateQueries({ queryKey: ["booking-detail", id] });
              }}
            >
              <Text style={styles.cancelText}>Report Late Return Visit</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      {booking.status === "COMPLETED" ? (
        <WarrantyTrackerCard
          bookingId={booking._id}
          warrantyHours={warrantyHours}
          warrantyExpiresAt={warrantyExpiresAt}
          claimsUsed={claimsUsed}
          hasOpenClaim={hasOpenClaim}
          onSubmitWarrantyClaim={async ({ description }) => {
            await updateBookingWarranty(booking._id, {
              action: "claim",
              reason: description,
            });
            setClaimsUsed((c) => c + 1);
            setHasOpenClaim(true);
            setErrorMsg(null);
            setFeedbackMsg("Warranty claim worker ko bhej diya gaya hai.");
            await queryClient.invalidateQueries({ queryKey: ["booking-detail", id] });
            await queryClient.invalidateQueries({ queryKey: ["bookings"] });
          }}
          onReportWarrantyRefusal={async ({ reason }) => {
            setErrorMsg(null);
            setFeedbackMsg(`Warranty refusal report record ho gayi (${reason}).`);
          }}
        />
      ) : null}

      {feedbackMsg ? <Text style={styles.success}>{feedbackMsg}</Text> : null}
      {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

      {canCancel ? (
        <View style={styles.cancelBox}>
          {!showCancelPicker ? (
            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={() => setShowCancelPicker(true)}
              disabled={cancelMutation.isPending}
            >
              <Text style={styles.cancelText}>Cancel Booking</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.card}>
              <Text style={styles.reviewTitle}>Cancel Karne Ki Wajah Chunein</Text>
              <View style={styles.reasonList}>
                {CANCEL_REASONS.map((r) => {
                  const active = cancelReason === r;
                  return (
                    <TouchableOpacity
                      key={r}
                      style={[styles.reasonChip, active && styles.reasonChipActive]}
                      onPress={() => setCancelReason(r)}
                    >
                      <Text style={[styles.reasonText, active && styles.reasonTextActive]}>
                        {r}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={styles.secondaryBtn}
                  onPress={() => setShowCancelPicker(false)}
                >
                  <Text style={styles.secondaryBtnText}>Wapas</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.confirmCancelBtn}
                  onPress={() => cancelMutation.mutate(cancelReason)}
                  disabled={cancelMutation.isPending}
                >
                  <Text style={styles.cancelText}>
                    {cancelMutation.isPending ? "Cancelling..." : "Confirm Cancel"}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      ) : null}

      {canReview ? (
        <View style={styles.card}>
          <Text style={styles.reviewTitle}>Rate This Service</Text>
          <View style={styles.starRow}>
            {[1, 2, 3, 4, 5].map((star) => (
              <TouchableOpacity
                key={star}
                style={[styles.starBtn, rating === star && styles.starBtnActive]}
                onPress={() => setRating(star)}
              >
                <Text style={styles.starText}>{star} ★</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TextInput
            style={[styles.input, { height: 80, textAlignVertical: "top" }]}
            placeholder="Kaam kaisa raha? Apna experience likhein..."
            placeholderTextColor="#6b7280"
            multiline
            value={comment}
            onChangeText={setComment}
          />
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => reviewMutation.mutate()}
            disabled={reviewMutation.isPending}
          >
            <Text style={styles.primaryBtnText}>
              {reviewMutation.isPending ? "Submitting..." : "Submit Review"}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {booking.status === "COMPLETED" && booking.isReviewed ? (
        <Text style={styles.success}>Aap is booking ka review submit kar chuke hain.</Text>
      ) : null}

      {booking.status === "COMPLETED" || booking.status === "CANCELLED" ? (
        <TouchableOpacity
          style={styles.bookAgainBtn}
          onPress={() => router.replace("/(customer)" as never)}
        >
          <Text style={styles.bookAgainText}>Book Another Worker</Text>
        </TouchableOpacity>
      ) : null}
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
    gap: 8,
  },
  topMetaRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  lateCard: { backgroundColor: "#291d0e", borderWidth: 1, borderColor: "#b45309", borderRadius: 12, padding: 14, gap: 8 },
  lateTitle: { color: "#fbbf24", fontSize: 14, fontWeight: "700" },
  contactActionRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  callBtn: { backgroundColor: "#10b981", paddingHorizontal: 14, paddingVertical: 7, borderRadius: 8 },
  callBtnText: { color: "#090d14", fontWeight: "700", fontSize: 12 },
  mapLinkBtn: { backgroundColor: "#1f2937", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 7 },
  mapLinkText: { color: "#38bdf8", fontWeight: "600", fontSize: 12 },
  status: { color: "#38bdf8", fontSize: 12, fontWeight: "700" },
  feeText: { color: "#e5e7eb", fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] },
  workerName: { color: "#f9fafb", fontSize: 18, fontWeight: "700" },
  meta: { color: "#9ca3af", fontSize: 13 },
  commitmentText: { color: "#10b981", fontSize: 12, fontWeight: "600" },
  desc: { color: "#d1d5db", fontSize: 14, marginTop: 4, lineHeight: 20 },
  stepRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  stepPill: {
    backgroundColor: "#111827",
    borderWidth: 1,
    borderColor: "#1f2937",
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
  },
  stepPillDone: { backgroundColor: "#0f2942", borderColor: "#38bdf8" },
  stepText: { color: "#6b7280", fontSize: 10, fontWeight: "700" },
  stepTextDone: { color: "#38bdf8" },
  cancelBox: { gap: 8 },
  cancelBtn: {
    backgroundColor: "#2d1215",
    borderWidth: 1,
    borderColor: "#7f1d1d",
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: "center",
  },
  confirmCancelBtn: {
    flex: 1,
    backgroundColor: "#7f1d1d",
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: "center",
  },
  cancelText: { color: "#fca5a5", fontWeight: "700", fontSize: 14 },
  reasonList: { gap: 8 },
  reasonChip: {
    backgroundColor: "#0d131f",
    borderWidth: 1,
    borderColor: "#1f2937",
    padding: 10,
    borderRadius: 8,
  },
  reasonChipActive: { borderColor: "#38bdf8", backgroundColor: "#0f2942" },
  reasonText: { color: "#9ca3af", fontSize: 13 },
  reasonTextActive: { color: "#f9fafb", fontWeight: "600" },
  actionRow: { flexDirection: "row", gap: 10, marginTop: 4 },
  secondaryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: "#1f2937",
    justifyContent: "center",
  },
  secondaryBtnText: { color: "#e5e7eb", fontSize: 13, fontWeight: "600" },
  reviewTitle: { color: "#f9fafb", fontSize: 15, fontWeight: "700" },
  starRow: { flexDirection: "row", gap: 8 },
  starBtn: {
    backgroundColor: "#0d131f",
    borderWidth: 1,
    borderColor: "#1f2937",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  starBtnActive: { borderColor: "#f59e0b", backgroundColor: "#291d06" },
  starText: { color: "#fbbf24", fontWeight: "700" },
  input: {
    backgroundColor: "#0d131f",
    color: "#f9fafb",
    borderWidth: 1,
    borderColor: "#1f2937",
    borderRadius: 10,
    padding: 12,
    fontSize: 14,
  },
  primaryBtn: {
    backgroundColor: "#38bdf8",
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: "center",
  },
  primaryBtnText: { color: "#090d14", fontWeight: "700", fontSize: 15 },
  bookAgainBtn: {
    backgroundColor: "#111827",
    borderWidth: 1,
    borderColor: "#374151",
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: "center",
  },
  bookAgainText: { color: "#e5e7eb", fontWeight: "700", fontSize: 14 },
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
