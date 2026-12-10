import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";
import { tokenStorage } from "../lib/secureStorage";
import { useSession } from "../store/session";

const API_URL =
  process.env.EXPO_PUBLIC_API_URL ?? "http://192.168.100.249:3000/api/v1";

// Raw client without interceptors prevents infinite refresh loops
const rawClient = axios.create({
  baseURL: API_URL,
  timeout: 15000,
  headers: { "Content-Type": "application/json" },
});

export const api = axios.create({
  baseURL: API_URL,
  timeout: 15000,
  headers: { "Content-Type": "application/json" },
});

api.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
  const token = await tokenStorage.getAccessToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise: Promise<string> | null = null;

async function performSingleFlightRefresh(): Promise<string> {
  const refreshToken = await tokenStorage.getRefreshToken();
  if (!refreshToken) {
    throw new Error("No refresh token available");
  }

  const res = await rawClient.post("/auth/refresh", { refreshToken });
  const payload = res.data?.data ?? res.data;
  const newAccessToken: string | undefined = payload?.accessToken;
  const newRefreshToken: string = payload?.refreshToken ?? refreshToken;

  if (!newAccessToken) {
    throw new Error("Refresh response missing accessToken");
  }

  await tokenStorage.saveTokens(newAccessToken, newRefreshToken);
  return newAccessToken;
}

interface RetryConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as RetryConfig | undefined;
    const isAuthRoute = original?.url?.includes("/auth/");

    if (
      !original ||
      error.response?.status !== 401 ||
      original._retry ||
      isAuthRoute
    ) {
      return Promise.reject(error);
    }

    original._retry = true;

    refreshPromise ??= performSingleFlightRefresh().finally(() => {
      refreshPromise = null;
    });

    try {
      const freshAccessToken = await refreshPromise;
      original.headers.Authorization = `Bearer ${freshAccessToken}`;
      return api(original);
    } catch (refreshErr) {
      await useSession.getState().signOut();
      return Promise.reject(refreshErr);
    }
  }
);
