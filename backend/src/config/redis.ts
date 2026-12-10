import Redis from "ioredis";
import { env } from "./env";
import { logger } from "../shared/utils/logger";

export const redis = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: 3,
});

redis.on("connect", () => logger.info("redis_connected"));
redis.on("error", (err) => logger.error({ err }, "redis_error"));
