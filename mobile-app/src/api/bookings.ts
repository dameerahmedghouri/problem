import { api } from "./client";

export type BookingStatus =
  | "PENDING"
  | "ACCEPTED"
  | "ON_THE_WAY"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED";

export interface DispatchCommitmentInfo {
  mode: "ASAP_ETA" | "LATER_TIME";
  etaMinutes?: number;
  scheduledForIso: string;
  label: string;
}

export interface WarrantyClaimInfo {
  status: "NONE" | "OPEN" | "RESOLVED" | "REFUSED";
  reason?: string;
  refusalReason?: string;
  returnEtaMinutes?: number;
  returnScheduledAt?: string;
  reportedLate?: boolean;
  claimedAt?: string;
  resolvedAt?: string;
}

export interface BookingItem {
  _id: string;
  customerId: string | { _id?: string; fullName?: string; phoneNumber?: string; avatarUrl?: string };
  workerProfileId: string;
  workerUserId: string | { _id?: string; fullName?: string; phoneNumber?: string; avatarUrl?: string };
  category: string;
  description: string;
  addressText: string;
  customerLocation?: { type: "Point"; coordinates: [number, number] };
  serviceMode?: "AT_HOME" | "AT_SHOP";
  quotedVisitFeePkr: number;
  status: BookingStatus;
  cancellationReason?: string;
  noShowReported?: boolean;
  warrantyHours?: number;
  warrantyClaim?: WarrantyClaimInfo;
  commitment?: DispatchCommitmentInfo;
  liveWorkerLocation?: { lat: number; lng: number; updatedAt: string };
  cancelledBy?: "customer" | "worker";
  isReviewed: boolean;
  version: number;
  updatedAt: string;
}

export interface BookingDetailPayload {
  booking: BookingItem;
  customer: {
    id: string;
    fullName: string;
    avatarUrl?: string;
    phoneNumber: string | null;
  } | null;
  worker: {
    id: string;
    fullName: string;
    avatarUrl?: string;
    phoneNumber: string | null;
    areaName?: string;
    location?: { type: "Point"; coordinates: [number, number] } | null;
  } | null;
}

export interface WorkerReviewItem {
  _id: string;
  rating: number;
  comment: string;
  createdAt: string;
  customerId?: {
    _id: string;
    fullName: string;
  };
}

export async function fetchMyBookings(): Promise<BookingItem[]> {
  const res = await api.get("/bookings");
  return res.data?.data?.bookings ?? [];
}

export async function fetchBookingDetail(bookingId: string): Promise<BookingDetailPayload> {
  const res = await api.get(`/bookings/${bookingId}`);
  return res.data?.data;
}

export async function updateBookingStatus(
  bookingId: string,
  payload: {
    action: "accept" | "on_the_way" | "start" | "complete" | "cancel";
    cancellationReason?: string;
    noShowReported?: boolean;
    commitment?: DispatchCommitmentInfo;
  }
): Promise<BookingItem> {
  const res = await api.patch(`/bookings/${bookingId}/status`, payload);
  return res.data?.data?.booking;
}

export async function submitBookingReview(input: {
  bookingId: string;
  rating: number;
  comment: string;
}): Promise<void> {
  await api.post("/reviews", input);
}

export async function fetchWorkerReviews(workerProfileId: string): Promise<WorkerReviewItem[]> {
  const res = await api.get(`/reviews/worker/${workerProfileId}`);
  return res.data?.data?.reviews ?? [];
}

export async function postLiveWorkerLocation(
  bookingId: string,
  coords: { lat: number; lng: number }
): Promise<{ lat: number; lng: number; updatedAt: string }> {
  const res = await api.post(`/bookings/${bookingId}/live-location`, coords);
  return res.data?.data?.liveWorkerLocation;
}

export async function updateBookingWarranty(
  bookingId: string,
  payload: {
    action: "claim" | "commit_return" | "resolve" | "refuse" | "report_late";
    reason?: string;
    returnEtaMinutes?: number;
  }
): Promise<BookingItem> {
  const res = await api.post(`/bookings/${bookingId}/warranty`, payload);
  return res.data?.data?.booking;
}
