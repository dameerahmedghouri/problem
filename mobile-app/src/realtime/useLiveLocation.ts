import { useEffect, useState } from "react";
import { createAuthenticatedSocket } from "./socketClient";

export interface LiveLocationPoint {
  lat: number;
  lng: number;
  updatedAt: string;
}

export function useLiveLocation(
  bookingId?: string,
  enabled: boolean = false,
  initialLocation?: LiveLocationPoint | null
): LiveLocationPoint | null {
  const [liveLoc, setLiveLoc] = useState<LiveLocationPoint | null>(initialLocation ?? null);

  useEffect(() => {
    if (initialLocation) {
      setLiveLoc(initialLocation);
    }
  }, [initialLocation?.lat, initialLocation?.lng, initialLocation?.updatedAt]);

  useEffect(() => {
    if (!bookingId || !enabled) return;
    let mounted = true;
    let sockRef: Awaited<ReturnType<typeof createAuthenticatedSocket>> = null;

    const handleLocation = (payload: {
      bookingId?: string;
      lat: number;
      lng: number;
      updatedAt: string;
    }) => {
      if (payload.bookingId && payload.bookingId !== bookingId) return;
      if (mounted) {
        setLiveLoc({ lat: payload.lat, lng: payload.lng, updatedAt: payload.updatedAt });
      }
    };

    (async () => {
      sockRef = await createAuthenticatedSocket();
      if (!mounted || !sockRef) return;
      sockRef.emit("booking:join", bookingId);
      sockRef.on("booking:location", handleLocation);
    })();

    return () => {
      mounted = false;
      if (sockRef) {
        sockRef.emit("booking:leave", bookingId);
        sockRef.off("booking:location", handleLocation);
      }
    };
  }, [bookingId, enabled]);

  return liveLoc;
}
