import http from "http";
import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { parseCorsOrigins } from "../config/cors";
import { AccessPayload } from "../modules/auth/token.service";
import { logger } from "../shared/utils/logger";

let io: Server | null = null;

export function getIO(): Server | null {
  return io;
}

export function initSocket(server: http.Server): Server {
  io = new Server(server, {
    cors: { origin: parseCorsOrigins() },
    transports: ["websocket", "polling"],
  });

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token as string | undefined;
    if (!token) {
      return next(new Error("unauthorized"));
    }
    try {
      const payload = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessPayload;
      socket.data.userId = payload.sub;
      socket.data.role = payload.role;
      next();
    } catch {
      next(new Error("unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    const userId = socket.data.userId as string;
    socket.join(`user:${userId}`);
    socket.on("booking:join", (bookingId: string) => {
      if (typeof bookingId === "string" && bookingId.length === 24) {
        socket.join(`booking:${bookingId}`);
      }
    });
    socket.on("booking:leave", (bookingId: string) => {
      if (typeof bookingId === "string" && bookingId.length === 24) {
        socket.leave(`booking:${bookingId}`);
      }
    });
    logger.debug({ userId, socketId: socket.id }, "socket_connected");

    socket.on("disconnect", (reason) => {
      logger.debug({ userId, reason }, "socket_disconnected");
    });
  });

  return io;
}

export function emitBookingUpdate(
  userIds: string[],
  payload: { id: string; status: string; version: number; updatedAt: string }
): void {
  if (!io) return;
  for (const uid of userIds) {
    io.to(`user:${uid}`).emit("booking:updated", payload);
  }
}

export function emitBookingMessage(
  userIds: string[],
  payload: { id: string; bookingId: string; senderId: string; senderRole: "customer" | "worker"; text: string; createdAt: string }
): void {
  if (!io) return;
  for (const uid of userIds) {
    io.to(`user:${uid}`).emit("booking:message", payload);
  }
}

export function emitBookingLocation(
  userIds: string[],
  payload: { bookingId: string; lat: number; lng: number; updatedAt: string }
): void {
  if (!io) return;
  for (const uid of userIds) {
    io.to(`user:${uid}`).emit("booking:location", payload);
  }
}
