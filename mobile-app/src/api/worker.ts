import { api } from "./client";
import { PortfolioMediaItem } from "../lib/cloudinaryUpload";

export type WorkerCategorySlug =
  | "plumber"
  | "electrician"
  | "ac_technician"
  | "carpenter"
  | "painter"
  | "appliance_repair";

export interface WorkerProfileData {
  _id: string;
  userId: string;
  category: WorkerCategorySlug;
  experienceYears: number;
  bio: string;
  visitFeePkr: number;
  serviceModes?: ("AT_HOME" | "AT_SHOP")[];
  shopAddress?: string;
  hourlyRatePkr: number;
  serviceRadiusKm: 1 | 3 | 5 | 10;
  isAvailable: boolean;
  isOnboardingComplete: boolean;
  isIdVerified?: boolean;
  verificationStatus?: "unsubmitted" | "pending" | "verified" | "rejected";
  verificationDocUrl?: string;
  portfolioMedia?: PortfolioMediaItem[];
  ratingAvg: number;
  totalReviews: number;
  areaName: string;
  location?: {
    type: "Point";
    coordinates: [number, number];
  };
}

export async function fetchMyWorkerProfile(): Promise<WorkerProfileData | null> {
  const res = await api.get("/workers/me/profile");
  return res.data?.data?.profile ?? null;
}

export async function saveWorkerProfile(input: {
  category: WorkerCategorySlug;
  experienceYears: number;
  bio: string;
  visitFeePkr: number;
  hourlyRatePkr: number;
  serviceRadiusKm: 1 | 3 | 5 | 10;
  lat: number;
  lng: number;
  areaName: string;
  serviceModes?: ("AT_HOME" | "AT_SHOP")[];
  shopAddress?: string;
}): Promise<WorkerProfileData> {
  const res = await api.put("/workers/me/profile", input);
  return res.data?.data?.profile;
}

export async function toggleWorkerAvailability(isAvailable: boolean): Promise<boolean> {
  const res = await api.patch("/workers/me/availability", { isAvailable });
  return Boolean(res.data?.data?.isAvailable);
}
