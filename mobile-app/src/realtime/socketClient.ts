import { io, Socket } from "socket.io-client";
import { tokenStorage } from "../lib/secureStorage";

const API_URL =
  process.env.EXPO_PUBLIC_API_URL ?? "http://192.168.100.249:3000/api/v1";

// Derive socket base origin from .../api/v1
const SOCKET_ORIGIN = API_URL.replace(/\/api\/v1\/?$/, "");

export async function createAuthenticatedSocket(): Promise<Socket | null> {
  const token = await tokenStorage.getAccessToken();
  if (!token) return null;

  return io(SOCKET_ORIGIN, {
    auth: { token },
    transports: ["websocket", "polling"],
    autoConnect: true,
    reconnection: true,
  });
}
