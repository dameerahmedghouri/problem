import profileMediaRoutes from "./routes/profileMedia.routes";
import mediaRoutes from "./routes/media.routes";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import rateLimit from "express-rate-limit";
import { parseCorsOrigins } from "./config/cors";
import { authRouter } from "./modules/auth/auth.routes";
import { categoryRouter } from "./modules/categories/category.routes";
import { workerRouter } from "./modules/workers/worker.routes";
import { bookingRouter } from "./modules/bookings/booking.routes";
import { reviewRouter } from "./modules/reviews/review.routes";
import { errorHandler } from "./shared/middleware/errorHandler";
import { RULES } from "./domain/rules/rules";
import { notificationRouter } from "./domain/notifications/outbox";

export function createApp() {
  const app = express();
  app.use(helmet());
  app.use(cors({ origin: parseCorsOrigins() }));
  app.use(compression());
  app.use(express.json({ limit: "1mb" }));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 180,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, code: "RATE_LIMITED", message: "Too many requests, please slow down." },
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      code: "AUTH_RATE_LIMITED",
      message: "Too many authentication attempts. Please try again later.",
    },
  });

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "problem-api", timestamp: new Date().toISOString() });
  });

  app.use("/api/v1", apiLimiter);
  app.get("/api/v1/config/rules", (_req, res) => {
    res.json({ success: true, data: { rules: RULES, version: RULES.version } });
  });
  app.use("/api/v1/auth", authLimiter, authRouter);
  app.use("/api/v1/media", mediaRoutes);
  app.use("/api/v1/media", profileMediaRoutes);
  app.use("/api/v1/categories", categoryRouter);
  app.use("/api/v1/workers", workerRouter);
  app.use("/api/v1/bookings", bookingRouter);
  app.use("/api/v1/reviews", reviewRouter);
  app.use("/api/v1/notifications", notificationRouter);
  app.use(errorHandler);

  return app;
}
