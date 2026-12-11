import http from "http";
import { createApp } from "./app";
import { env } from "./config/env";
import { connectDB } from "./config/db";
import "./config/redis";
import { initSocket } from "./realtime/socket";
import { startDeadlineSweep } from "./domain/scheduler/sweep";
import { logger } from "./shared/utils/logger";

async function bootstrap() {
  await connectDB();
  const app = createApp();
  const server = http.createServer(app);
  initSocket(server);
  startDeadlineSweep();

  server.listen(env.PORT, "0.0.0.0", () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, "server_started");
  });
}

bootstrap().catch((err) => {
  logger.fatal({ err }, "server_bootstrap_failed");
  process.exit(1);
});
