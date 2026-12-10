import mongoose from "mongoose";
import { env } from "./env";
import { logger } from "../shared/utils/logger";

export async function connectDB(): Promise<void> {
  await mongoose.connect(env.MONGO_URI);
  logger.info("mongodb_connected");
}
