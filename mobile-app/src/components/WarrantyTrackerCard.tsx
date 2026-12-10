import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  TextInput,
  StyleSheet,
  ActivityIndicator,
  Image,
} from "react-native";
import { APP_RULES } from "../config/rules.config";
import { getWarrantyCountdown } from "../utils/bookingTiming";
import * as ImagePicker from "expo-image-picker";
import {
  uploadAssetToCloudinary,
  type PickedUploadAsset,
} from "../lib/cloudinaryUpload";

export interface WarrantyTrackerCardProps {
  bookingId: string;
  warrantyHours: number; // 0 = No Warranty (mutual)
  warrantyExpiresAt?: string | null;
  claimsUsed?: number;
  hasOpenClaim?: boolean;
  onSubmitWarrantyClaim: (payload: {
    bookingId: string;
    description: string;
    proofImageUrl: string;
  }) => Promise<void>;
  onReportWarrantyRefusal: (payload: {
    bookingId: string;
    reason: string;
    details: string;
    proofImageUrl?: string;
  }) => Promise<void>;
}

const REFUSAL_REASONS = [
  "Worker refused to revisit",
  "Worker stopped answering calls/messages",
  "Worker demanded extra money for covered work",
  "Worker gave No Warranty without mutual agreement",
] as const;

export function WarrantyTrackerCard({
  bookingId,
  warrantyHours,
  warrantyExpiresAt,
  claimsUsed = 0,
  hasOpenClaim = false,
  onSubmitWarrantyClaim,
  onReportWarrantyRefusal,
}: WarrantyTrackerCardProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [claimModalOpen, setClaimModalOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);

  const [claimNote, setClaimNote] = useState("");
  const [claimImageUrl, setClaimImageUrl] = useState("");

  const [selectedReason, setSelectedReason] = useState<string>(REFUSAL_REASONS[0]);
  const [reportDetails, setReportDetails] = useState("");
  const [reportImageUrl, setReportImageUrl] = useState("");

  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const effectiveExpiryIso =
    warrantyHours > 0 ? warrantyExpiresAt ?? null : null;
  const countdown = getWarrantyCountdown(effectiveExpiryIso, nowMs);

  useEffect(() => {
    if (!countdown.hasWarranty || !countdown.isActive) return;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [countdown.hasWarranty, countdown.isActive]);

  const maxClaimsReached = claimsUsed >= APP_RULES.warranty.maxClaimsPerBooking;
  const canClaimNow =
    countdown.hasWarranty &&
    countdown.isActive &&
    !hasOpenClaim &&
    !maxClaimsReached;

  async function handleAttachPhoto(target: "claim" | "report") {
    setErrorMsg(null);
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        throw new Error("Photo library permission is required to choose an image.");
      }
      const pickerRes = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: false,
        quality: 0.8,
      });
      if (pickerRes.canceled || !pickerRes.assets?.[0]) return;
      const asset = pickerRes.assets[0];
      if (typeof asset.fileSize === "number" && asset.fileSize > 5 * 1024 * 1024) {
        throw new Error("Image size must be 5 MB or less.");
      }
      const uploadPayload: PickedUploadAsset = {
        uri: asset.uri,
        mimeType: asset.mimeType ?? "image/jpeg",
        fileName: asset.fileName ?? "proof.jpg",
        fileSize: asset.fileSize,
        mediaType: asset.type === "video" ? "video" : "image",
      };
      setUploadingPhoto(true);
      const uploadedUrl = await uploadAssetToCloudinary(uploadPayload, "portfolio");
      if (target === "claim") {
        setClaimImageUrl(uploadedUrl);
      } else {
        setReportImageUrl(uploadedUrl);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not upload proof photo.");
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleClaimSubmit() {
    setErrorMsg(null);
    const liveStatus = getWarrantyCountdown(effectiveExpiryIso, Date.now());
    if (!liveStatus.isActive) {
      setClaimModalOpen(false);
      setErrorMsg("Warranty timer has ended. Claim button is now locked.");
      return;
    }
    if (claimNote.trim().length < 10) {
      setErrorMsg("Please describe the repeat issue in at least 10 characters.");
      return;
    }
    if (!claimImageUrl) {
      setErrorMsg("Please attach a live photo of the issue as proof.");
      return;
    }

    try {
      setSubmitting(true);
      await onSubmitWarrantyClaim({
        bookingId,
        description: claimNote.trim(),
        proofImageUrl: claimImageUrl,
      });
      setClaimModalOpen(false);
      setClaimNote("");
      setClaimImageUrl("");
      setFeedbackMsg("Warranty claim submitted. Worker has 24h to respond.");
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to submit warranty claim.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRefusalReportSubmit() {
    setErrorMsg(null);
    if (reportDetails.trim().length < 10) {
      setErrorMsg("Please explain what happened (minimum 10 characters).");
      return;
    }

    try {
      setSubmitting(true);
      await onReportWarrantyRefusal({
        bookingId,
        reason: selectedReason,
        details: reportDetails.trim(),
        proofImageUrl: reportImageUrl || undefined,
      });
      setReportModalOpen(false);
      setReportDetails("");
      setReportImageUrl("");
      setFeedbackMsg("Warranty refusal report sent to admin for review.");
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to send report.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <Text style={styles.title}>Service Warranty</Text>
        <View
          style={[
            styles.badge,
            countdown.isActive
              ? styles.badgeActive
              : countdown.hasWarranty
                ? styles.badgeExpired
                : styles.badgeMutual,
          ]}
        >
          <Text style={styles.badgeText}>
            {countdown.isActive
              ? "ACTIVE"
              : countdown.hasWarranty
                ? "ENDED"
                : "NO WARRANTY"}
          </Text>
        </View>
      </View>

      {countdown.hasWarranty ? (
        <View style={styles.timerBox}>
          <Text style={styles.timerLabel}>
            {countdown.isActive
              ? `Warranty window (${warrantyHours}h) remaining:`
              : "Warranty window closed:"}
          </Text>
          <Text
            style={[
              styles.timerValue,
              !countdown.isActive && styles.timerExpiredText,
            ]}
          >
            {countdown.formattedLabel}
          </Text>
          <Text style={styles.meta}>
            Claims used: {claimsUsed}/{APP_RULES.warranty.maxClaimsPerBooking}
          </Text>
        </View>
      ) : (
        <Text style={styles.meta}>
          Completed with 0h warranty by mutual agreement. If warranty was denied
          unfairly, you can report below.
        </Text>
      )}

      {feedbackMsg ? <Text style={styles.success}>{feedbackMsg}</Text> : null}
      {errorMsg ? <Text style={styles.error}>{errorMsg}</Text> : null}

      {countdown.hasWarranty ? (
        <TouchableOpacity
          style={[styles.claimBtn, !canClaimNow && styles.claimBtnDisabled]}
          disabled={!canClaimNow}
          onPress={() => {
            setErrorMsg(null);
            setClaimModalOpen(true);
          }}
        >
          <Text
            style={[
              styles.claimBtnText,
              !canClaimNow && styles.claimBtnTextDisabled,
            ]}
          >
            {hasOpenClaim
              ? "Warranty Claim In Review"
              : maxClaimsReached
                ? "Max Claims Reached"
                : countdown.isActive
                  ? "Claim Warranty"
                  : "Claim Window Ended"}
          </Text>
        </TouchableOpacity>
      ) : null}

      <TouchableOpacity
        style={styles.reportLinkBtn}
        onPress={() => {
          setErrorMsg(null);
          setReportModalOpen(true);
        }}
      >
        <Text style={styles.reportLinkText}>
          Report Warranty Refusal / Unfair Denial
        </Text>
      </TouchableOpacity>

      {/* Warranty Claim Modal */}
      <Modal
        visible={claimModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setClaimModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Claim Free Rework Warranty</Text>
            <Text style={styles.meta}>
              Time remaining: {countdown.formattedLabel}
            </Text>

            <TextInput
              style={styles.input}
              placeholder="Explain what failed again on the repaired work..."
              placeholderTextColor="#64748b"
              multiline
              value={claimNote}
              onChangeText={setClaimNote}
            />

            <TouchableOpacity
              style={styles.photoBtn}
              onPress={() => void handleAttachPhoto("claim")}
              disabled={uploadingPhoto}
            >
              <Text style={styles.photoBtnText}>
                {uploadingPhoto
                  ? "Uploading Proof..."
                  : claimImageUrl
                    ? "Change Proof Photo"
                    : "+ Attach Proof Photo (Required)"}
              </Text>
            </TouchableOpacity>

            {claimImageUrl ? (
              <Image source={{ uri: claimImageUrl }} style={styles.previewImg} />
            ) : null}

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setClaimModalOpen(false)}
                disabled={submitting}
              >
                <Text style={styles.cancelBtnText}>Close</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.confirmBtn}
                onPress={() => void handleClaimSubmit()}
                disabled={submitting || uploadingPhoto}
              >
                {submitting ? (
                  <ActivityIndicator color="#0b0f17" />
                ) : (
                  <Text style={styles.confirmBtnText}>Submit Claim</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Report Warranty Refusal Modal */}
      <Modal
        visible={reportModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setReportModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Report Warranty Refusal</Text>
            <Text style={styles.meta}>
              Select why the worker refused or denied committed warranty:
            </Text>

            {REFUSAL_REASONS.map((reason) => {
              const active = selectedReason === reason;
              return (
                <TouchableOpacity
                  key={reason}
                  style={[styles.reasonChip, active && styles.reasonChipActive]}
                  onPress={() => setSelectedReason(reason)}
                >
                  <Text
                    style={[
                      styles.reasonChipText,
                      active && styles.reasonChipTextActive,
                    ]}
                  >
                    {reason}
                  </Text>
                </TouchableOpacity>
              );
            })}

            <TextInput
              style={styles.input}
              placeholder="Write details (what was agreed, call/chat summary)..."
              placeholderTextColor="#64748b"
              multiline
              value={reportDetails}
              onChangeText={setReportDetails}
            />

            <TouchableOpacity
              style={styles.photoBtn}
              onPress={() => void handleAttachPhoto("report")}
              disabled={uploadingPhoto}
            >
              <Text style={styles.photoBtnText}>
                {uploadingPhoto
                  ? "Uploading..."
                  : reportImageUrl
                    ? "Change Screenshot/Photo"
                    : "+ Attach Photo / Chat Screenshot (Optional)"}
              </Text>
            </TouchableOpacity>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setReportModalOpen(false)}
                disabled={submitting}
              >
                <Text style={styles.cancelBtnText}>Close</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.dangerBtn}
                onPress={() => void handleRefusalReportSubmit()}
                disabled={submitting || uploadingPhoto}
              >
                {submitting ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.dangerBtnText}>Send Report</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#151d2b",
    borderWidth: 1,
    borderColor: "#263349",
    borderRadius: 12,
    padding: 16,
    gap: 12,
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  title: { color: "#f8fafc", fontSize: 16, fontWeight: "800" },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  badgeActive: { backgroundColor: "#064e3b" },
  badgeExpired: { backgroundColor: "#334155" },
  badgeMutual: { backgroundColor: "#1e293b" },
  badgeText: { color: "#f8fafc", fontSize: 11, fontWeight: "800" },
  timerBox: {
    backgroundColor: "#0d131f",
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: "#1e293b",
    gap: 4,
  },
  timerLabel: { color: "#94a3b8", fontSize: 12 },
  timerValue: { color: "#34d399", fontSize: 20, fontWeight: "800" },
  timerExpiredText: { color: "#94a3b8" },
  meta: { color: "#94a3b8", fontSize: 12, lineHeight: 18 },
  claimBtn: {
    backgroundColor: "#38bdf8",
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: "center",
  },
  claimBtnDisabled: {
    backgroundColor: "#1e293b",
    borderWidth: 1,
    borderColor: "#334155",
  },
  claimBtnText: { color: "#0b0f17", fontWeight: "800", fontSize: 14 },
  claimBtnTextDisabled: { color: "#64748b" },
  reportLinkBtn: {
    paddingVertical: 8,
    alignItems: "center",
  },
  reportLinkText: { color: "#fca5a5", fontSize: 12, fontWeight: "700" },
  success: {
    backgroundColor: "#064e3b",
    color: "#a7f3d0",
    padding: 10,
    borderRadius: 8,
    fontSize: 12,
  },
  error: {
    backgroundColor: "#451a1a",
    color: "#fca5a5",
    padding: 10,
    borderRadius: 8,
    fontSize: 12,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.72)",
    justifyContent: "center",
    padding: 18,
  },
  modalCard: {
    backgroundColor: "#151d2b",
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: "#263349",
    gap: 10,
  },
  modalTitle: { color: "#f8fafc", fontSize: 17, fontWeight: "800" },
  input: {
    backgroundColor: "#0d131f",
    borderWidth: 1,
    borderColor: "#263349",
    borderRadius: 10,
    padding: 12,
    color: "#f8fafc",
    minHeight: 80,
    textAlignVertical: "top",
    fontSize: 13,
  },
  photoBtn: {
    backgroundColor: "#0c2d48",
    borderWidth: 1,
    borderColor: "#38bdf8",
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: "center",
  },
  photoBtnText: { color: "#38bdf8", fontWeight: "700", fontSize: 12 },
  previewImg: { width: "100%", height: 120, borderRadius: 8 },
  reasonChip: {
    backgroundColor: "#0d131f",
    borderWidth: 1,
    borderColor: "#263349",
    borderRadius: 8,
    padding: 10,
  },
  reasonChipActive: {
    borderColor: "#f87171",
    backgroundColor: "#2c1518",
  },
  reasonChipText: { color: "#cbd5e1", fontSize: 12, fontWeight: "600" },
  reasonChipTextActive: { color: "#fca5a5", fontWeight: "700" },
  modalActions: { flexDirection: "row", gap: 10, marginTop: 4 },
  cancelBtn: {
    flex: 1,
    backgroundColor: "#1e293b",
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: "center",
  },
  cancelBtnText: { color: "#cbd5e1", fontWeight: "700", fontSize: 13 },
  confirmBtn: {
    flex: 1,
    backgroundColor: "#38bdf8",
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: "center",
  },
  confirmBtnText: { color: "#0b0f17", fontWeight: "800", fontSize: 13 },
  dangerBtn: {
    flex: 1,
    backgroundColor: "#dc2626",
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: "center",
  },
  dangerBtnText: { color: "#ffffff", fontWeight: "800", fontSize: 13 },
});
