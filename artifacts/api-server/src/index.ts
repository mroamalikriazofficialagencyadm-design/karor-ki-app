import app from "./app";
import { logger } from "./lib/logger";
import { pool } from "@workspace/db";
import { createMalikWsServer } from "./lib/malik-ws.js";
import { startYouTubeFetcher } from "./lib/youtube-fetcher.js";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const server = app.listen(port, (err?: Error) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }
  logger.info({ port }, "Server listening");
});

// Attach Malik WebSocket signaling server to the same HTTP server
createMalikWsServer(server);

// Start the daily YouTube content fetcher (fires 60s after boot + 02:00 UTC daily)
startYouTubeFetcher();

// ── Graceful shutdown ─────────────────────────────────────────────────────────
// Handles SIGTERM (container stop, rolling deployment, load-balancer drain).
// Steps:
//   1. Stop accepting new connections (server.close)
//   2. Wait for in-flight requests to finish (up to 25s)
//   3. Close DB pool (flush connections back to the pool)
//   4. Exit cleanly — load balancer marks instance healthy again
//
// This ensures zero dropped requests during deployments and auto-restarts.

let shuttingDown = false;

function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, "Graceful shutdown initiated");

  // Hard-kill safety net: if graceful drain takes > 30s, force exit
  const hardKill = setTimeout(() => {
    logger.error("Graceful shutdown timeout — forcing exit");
    process.exit(1);
  }, 30_000);
  hardKill.unref(); // Don't prevent process from exiting naturally

  server.close(async () => {
    logger.info("HTTP server closed — draining DB pool");
    try {
      await pool.end();
      logger.info("DB pool drained — exiting cleanly");
    } catch (err) {
      logger.error({ err }, "DB pool drain failed");
    }
    process.exit(0);
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT",  () => shutdown("SIGINT"));

// Catch unhandled promise rejections — log and keep server alive
process.on("unhandledRejection", (reason) => {
  logger.error({ reason }, "Unhandled promise rejection");
});

process.on("uncaughtException", (err) => {
  logger.error({ err }, "Uncaught exception — initiating shutdown");
  shutdown("uncaughtException");
});
