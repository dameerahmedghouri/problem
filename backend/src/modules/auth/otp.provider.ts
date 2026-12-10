import crypto from "crypto";
import { redis } from "../../config/redis";
import { env } from "../../config/env";
import { logger } from "../../shared/utils/logger";
import { AppError } from "../../shared/errors/AppError";

export interface OtpProvider {
  send(phoneE164: string, code: string): Promise<void>;
}

class DevConsoleOtpProvider implements OtpProvider {
  async send(phoneE164: string, code: string): Promise<void> {
    if (env.NODE_ENV !== "production") {
      logger.info({ phoneNumber: phoneE164, otp: code }, "dev_otp_generated");
    }
  }
}

export const otpProvider: OtpProvider = new DevConsoleOtpProvider();

const OTP_TTL_SECONDS = 300; // 5 minutes
const COOLDOWN_TTL_SECONDS = 60; // 60s resend cooldown
const MAX_ATTEMPTS = 5;

export async function generateAndSendOtp(phoneE164: string): Promise<void> {
  const cooldownKey = `otp:cooldown:${phoneE164}`;
  const inCooldown = await redis.get(cooldownKey);
  if (inCooldown) {
    throw new AppError("Please wait 60 seconds before requesting another OTP", 429, "OTP_COOLDOWN");
  }

  const code = crypto.randomInt(100000, 999999).toString();
  await redis.set(`otp:code:${phoneE164}`, code, "EX", OTP_TTL_SECONDS);
  await redis.set(`otp:attempts:${phoneE164}`, "0", "EX", OTP_TTL_SECONDS);
  await redis.set(cooldownKey, "1", "EX", COOLDOWN_TTL_SECONDS);

  await otpProvider.send(phoneE164, code);
}

export async function verifyStoredOtp(phoneE164: string, code: string): Promise<void> {
  const codeKey = `otp:code:${phoneE164}`;
  const attemptsKey = `otp:attempts:${phoneE164}`;

  const stored = await redis.get(codeKey);
  if (!stored) {
    throw new AppError("OTP expired or not requested", 400, "OTP_EXPIRED");
  }

  const attempts = Number((await redis.get(attemptsKey)) ?? "0");
  if (attempts >= MAX_ATTEMPTS) {
    await redis.del(codeKey, attemptsKey);
    throw new AppError("Too many wrong OTP attempts. Request a new OTP.", 429, "OTP_MAX_ATTEMPTS");
  }

  if (stored !== code) {
    await redis.incr(attemptsKey);
    throw new AppError("Invalid OTP code", 400, "INVALID_OTP");
  }

  await redis.del(codeKey, attemptsKey, `otp:cooldown:${phoneE164}`);
}
