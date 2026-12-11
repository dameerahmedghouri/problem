import { io, Socket } from "socket.io-client";
import { tokenStorage } from "../lib/secureStorage";

const API_URL =
  process.env.EXPO_PUBLIC_API_URL ?? "http://192.168.100.249:3000/api/v1";

const SOCKET_ORIGIN = API_URL.replace(/\/api\/v1\/?$/, "");

let sharedSocket: Socket | null = null;

export async function createAuthenticatedSocket(): Promise<Socket | null> {
  const token = await tokenStorage.getAccessToken();
  if (!token) return null;

  if (sharedSocket && sharedSocket.connected) {
    return sharedSocket;
  }

  sharedSocket = io(SOCKET_ORIGIN, {
    auth: async (cb) => {
      const latestToken = await tokenStorage.getAccessToken();
      cb({ token: latestToken ?? token });
    },
    transports: ["websocket", "polling"],
    autoConnect: true,
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
  });

  return sharedSocket;
}

export function getSharedSocket(): Socket | null {
  return sharedSocket;
}
