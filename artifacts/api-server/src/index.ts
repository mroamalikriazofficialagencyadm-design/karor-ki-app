import app from "./app";
import { logger } from "./lib/logger";
import { validateEnv } from "./lib/env-check.js";
import { pool } from "@workspace/db";
import { createMalikWsServer } from "./lib/malik-ws.js";
import { startYouTubeFetcher }  from "./lib/youtube-fetcher.js";
import { startResourceMonitor } from "./lib/resource-monitor.js";
import { startHealthChecker }  from "./lib/health-checker.js";
import { alertServerCrash, alertUnhandledRejection } from "./lib/alerting.js";
import { refreshSecretCache } from "./lib/admin-secret.js";

// Validate all required environment variables before starting any service.
// Exits immediately with a clear error message if anything is missing.
validateEnv();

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

// Pre-load admin secret from DB (so password changes survive server restarts)
void refreshSecretCache();

// Start the daily YouTube content fetcher (fires 60s after boot + 02:00 UTC daily)
startYouTubeFetcher();

// Start the server health checker (probes server_configs every 60s, auto-failover)
startHealthChecker();

// Start the resource monitor (checks DB size + RAM against free-tier limits every 60 min)
startResourceMonitor();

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

// Catch unhandled promise rejections — log, alert, and keep server alive
process.on("unhandledRejection", (reason) => {
  logger.error({ reason }, "Unhandled promise rejection");
  alertUnhandledRejection(String(reason));
});

process.on("uncaughtException", (err) => {
  logger.fatal({ err }, "Uncaught exception — alerting then shutting down");
  // Fire the crash alert, give the webhook fetch 2 s to send, then exit cleanly.
  // Replit automatically restarts the process after exit.
  alertServerCrash(err.message);
  setTimeout(() => shutdown("uncaughtException"), 2_000);
});
