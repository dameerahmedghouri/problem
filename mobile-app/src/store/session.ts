import { create } from "zustand";
import { tokenStorage } from "../lib/secureStorage";
import { queryClient } from "../lib/queryClient";

export type AppRole = "customer" | "worker";

export interface SessionUser {
  id: string;
  fullName: string;
  phoneNumber: string;
  role: AppRole;
  isPhoneVerified: boolean;
  avatarUrl?: string;
}

interface SessionState {
  status: "hydrating" | "authenticated" | "unauthenticated";
  user: SessionUser | null;
  hydrate: (fetcher: () => Promise<SessionUser | null>) => Promise<void>;
  signIn: (
    user: SessionUser,
    tokens: { accessToken: string; refreshToken: string }
  ) => Promise<void>;
  signOut: (serverLogout?: () => Promise<void>) => Promise<void>;
}

export const useSession = create<SessionState>((set) => ({
  status: "hydrating",
  user: null,

  hydrate: async (fetcher) => {
    try {
      const refresh = await tokenStorage.getRefreshToken();
      if (!refresh) {
        set({ status: "unauthenticated", user: null });
        return;
      }
      const user = await fetcher();
      if (!user || (user.role !== "customer" && user.role !== "worker")) {
        await tokenStorage.clearTokens();
        set({ status: "unauthenticated", user: null });
        return;
      }
      set({ status: "authenticated", user });
    } catch {
      await tokenStorage.clearTokens();
      set({ status: "unauthenticated", user: null });
    }
  },

  signIn: async (user, tokens) => {
    if (user.role !== "customer" && user.role !== "worker") {
      throw new Error("Unsupported account role for mobile client.");
    }
    queryClient.clear();
    await tokenStorage.saveTokens(tokens.accessToken, tokens.refreshToken);
    set({ status: "authenticated", user });
  },

  signOut: async (serverLogout) => {
    try {
      if (serverLogout) await serverLogout();
    } catch {
      // Clear local session even if network is offline
    } finally {
      queryClient.clear();
      await tokenStorage.clearTokens();
      set({ status: "unauthenticated", user: null });
    }
  },
}));
