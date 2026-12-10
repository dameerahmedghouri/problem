import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { createAuthenticatedSocket } from "./socketClient";
import { useSession } from "../store/session";

/** Subscribes to server booking updates and invalidates booking React Query caches. */
export function useBookingSocketSync(): void {
  const queryClient = useQueryClient();
  const userId = useSession((s) => s.user?.id);

  useEffect(() => {
    if (!userId) return;
    let activeSocket: Awaited<ReturnType<typeof createAuthenticatedSocket>> = null;
    let mounted = true;

    (async () => {
      activeSocket = await createAuthenticatedSocket();
      if (!mounted || !activeSocket) return;
      activeSocket.on("booking:updated", (payload?: { id?: string }) => {
        void queryClient.invalidateQueries({ queryKey: ["bookings"] });
        if (payload?.id) {
          void queryClient.invalidateQueries({ queryKey: ["booking-detail", payload.id] });
        } else {
          void queryClient.invalidateQueries({ queryKey: ["booking-detail"] });
        }
      });
    })();

    return () => {
      mounted = false;
      if (activeSocket) {
        activeSocket.removeAllListeners();
        activeSocket.disconnect();
      }
    };
  }, [queryClient, userId]);
}
