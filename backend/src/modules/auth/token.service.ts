import jwt from "jsonwebtoken";
import crypto from "crypto";
import { env } from "../../config/env";
import { redis } from "../../config/redis";
import { UserRole } from "./user.model";
import { AppError } from "../../shared/errors/AppError";

export interface AccessPayload {
  sub: string;
  role: UserRole;
}

export interface RefreshPayload {
  sub: string;
  jti: string;
}

const REFRESH_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days

export async function issueTokenPair(userId: string, role: UserRole) {
  const jti = crypto.randomUUID();

  const accessToken = jwt.sign({ sub: userId, role } satisfies AccessPayload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions["expiresIn"],
  });

  const refreshToken = jwt.sign({ sub: userId, jti } satisfies RefreshPayload, env.JWT_REFRESH_SECRET, {
    expiresIn: env.JWT_REFRESH_EXPIRES_IN as jwt.SignOptions["expiresIn"],
  });

  await redis.set(`refresh:${userId}:${jti}`, "1", "EX", REFRESH_TTL_SECONDS);
  return { accessToken, refreshToken };
}

export async function rotateRefreshToken(token: string) {
  let decoded: RefreshPayload;
  try {
    decoded = jwt.verify(token, env.JWT_REFRESH_SECRET) as RefreshPayload;
  } catch {
    throw new AppError("Invalid or expired refresh token", 401, "INVALID_REFRESH_TOKEN");
  }

  const key = `refresh:${decoded.sub}:${decoded.jti}`;
  const exists = await redis.del(key); // Atomic check + delete (single-use rotation)
  if (!exists) {
    throw new AppError("Refresh token already used or revoked", 401, "REFRESH_TOKEN_REUSED");
  }

  return decoded.sub;
}

export async function revokeRefreshToken(token: string): Promise<void> {
  try {
    const decoded = jwt.verify(token, env.JWT_REFRESH_SECRET) as RefreshPayload;
    await redis.del(`refresh:${decoded.sub}:${decoded.jti}`);
  } catch {
    // Ignore invalid token on logout
  }
}
