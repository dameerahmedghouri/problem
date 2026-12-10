import { api } from "./client";
import { AppRole, SessionUser } from "../store/session";

export interface AuthSessionPayload {
  user: SessionUser;
  accessToken: string;
  refreshToken: string;
}

export async function registerUser(input: {
  fullName: string;
  phoneNumber: string;
  password: string;
  role: AppRole;
}): Promise<{ user: SessionUser; message: string }> {
  const res = await api.post("/auth/register", input);
  const data = res.data?.data ?? res.data;
  return {
    user: data.user,
    message: res.data?.message ?? "OTP sent",
  };
}

export async function verifyOtpCode(input: {
  phoneNumber: string;
  otp: string;
}): Promise<AuthSessionPayload> {
  const res = await api.post("/auth/verify-otp", input);
  return res.data?.data ?? res.data;
}

export async function resendOtpCode(phoneNumber: string): Promise<void> {
  await api.post("/auth/resend-otp", { phoneNumber });
}

export async function loginUser(input: {
  phoneNumber: string;
  password: string;
}): Promise<AuthSessionPayload> {
  const res = await api.post("/auth/login", input);
  return res.data?.data ?? res.data;
}

export async function fetchCurrentUser(): Promise<SessionUser | null> {
  const res = await api.get("/auth/me");
  const data = res.data?.data ?? res.data;
  return data?.user ?? null;
}

export async function logoutOnServer(refreshToken: string | null): Promise<void> {
  if (!refreshToken) return;
  await api.post("/auth/logout", { refreshToken });
}
