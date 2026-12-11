import { useEffect } from "react";
import { AppState } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { createAuthenticatedSocket } from "./socketClient";
import { useSession } from "../store/session";

export function useBookingSocketSync(): void {
  const queryClient = useQueryClient();
  const userId = useSession((s) => s.user?.id);

  useEffect(() => {
    if (!userId) return;
    let activeSocket: Awaited<ReturnType<typeof createAuthenticatedSocket>> = null;
    let mounted = true;

    const syncAll = () => {
      void queryClient.invalidateQueries({ queryKey: ["bookings"] });
      void queryClient.invalidateQueries({ queryKey: ["booking-detail"] });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    };

    (async () => {
      activeSocket = await createAuthenticatedSocket();
      if (!mounted || !activeSocket) return;

      activeSocket.on("connect", syncAll);

      activeSocket.on("booking:updated", (payload?: { id?: string }) => {
        void queryClient.invalidateQueries({ queryKey: ["bookings"] });
        if (payload?.id) {
          void queryClient.invalidateQueries({ queryKey: ["booking-detail", payload.id] });
        } else {
          void queryClient.invalidateQueries({ queryKey: ["booking-detail"] });
        }
      });

      activeSocket.on("notification:new", () => {
        void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      });
    })();

    const appSub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        syncAll();
      }
    });

    return () => {
      mounted = false;
      appSub.remove();
      if (activeSocket) {
        activeSocket.off("connect", syncAll);
        activeSocket.off("booking:updated");
        activeSocket.off("notification:new");
      }
    };
  }, [queryClient, userId]);
}
