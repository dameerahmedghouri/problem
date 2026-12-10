import { api } from "./client";
import { PortfolioMediaItem } from "../lib/cloudinaryUpload";

export interface ServiceCategory {
  slug: string;
  label: string;
  labelUr: string;
  icon: string;
}

export interface NearbyWorker {
  id: string;
  userId: string;
  fullName: string;
  avatarUrl?: string;
  isIdVerified?: boolean;
  portfolioMedia?: PortfolioMediaItem[];
  isPhoneVerified: boolean;
  category: string;
  experienceYears: number;
  bio: string;
  visitFeePkr: number;
  serviceModes?: ("AT_HOME" | "AT_SHOP")[];
  shopAddress?: string;
  hourlyRatePkr: number;
  serviceRadiusKm: number;
  isAvailable?: boolean;
  ratingAvg: number;
  totalReviews: number;
  areaName: string;
  distanceKm?: number;
  approxLocation: {
    lat: number;
    lng: number;
  };
}

export async function fetchCategories(): Promise<ServiceCategory[]> {
  const res = await api.get("/categories");
  return res.data?.data?.categories ?? [];
}

export async function fetchNearbyWorkers(params: {
  lat: number;
  lng: number;
  radiusKm: number;
  category?: string;
}): Promise<NearbyWorker[]> {
  const res = await api.get("/workers/nearby", {
    params: {
      lat: params.lat,
      lng: params.lng,
      radiusKm: params.radiusKm,
      ...(params.category ? { category: params.category } : {}),
    },
  });
  return res.data?.data?.workers ?? [];
}

export async function fetchWorkerById(id: string): Promise<NearbyWorker> {
  const res = await api.get(`/workers/${id}`);
  return res.data?.data?.worker;
}

export async function createBookingRequest(input: {
  workerProfileId: string;
  description: string;
  addressText: string;
  lat: number;
  lng: number;
  serviceMode?: "AT_HOME" | "AT_SHOP";
}) {
  const res = await api.post("/bookings", input);
  return res.data?.data?.booking;
}
