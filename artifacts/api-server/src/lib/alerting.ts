/**
 * Alerting — Zero-maintenance crash and health notifications.
 *
 * Set ALERT_WEBHOOK_URL in Replit Secrets to activate.
 * Works with any HTTP webhook endpoint:
 *   • Discord:  Server Settings → Integrations → Webhooks → copy URL
 *   • Slack:    api.slack.com/apps → Incoming Webhooks → copy URL
 *   • Email:    Zapier/Make.com trigger → "Catch Hook" → send email
 *   • ntfy.sh:  https://ntfy.sh/<your-topic>  (free, no signup)
 *
 * Alert levels:
 *   CRITICAL  — app crashed / circuit opened / routes down
 *   WARNING   — high content failure rate / memory pressure
 *   INFO      — server started (confirms recovery after crash)
 *
 * Fires are rate-limited: same alert type won't repeat within COOLDOWN_MS.
 * All failures are silent — alerting never crashes the server.
 */

import { logger } from "./logger.js";

const WEBHOOK_URL  = process.env["ALERT_WEBHOOK_URL"] ?? "";
const APP_NAME     = "Karor Ki App";
const COOLDOWN_MS  = 5 * 60 * 1000;   // 5-minute cooldown per alert key

const lastFiredAt = new Map<string, number>();

export type AlertLevel = "CRITICAL" | "WARNING" | "INFO";

export interface AlertPayload {
  level:   AlertLevel;
  title:   string;
  message: string;
  key:     string;          // dedup key — cooldown applied per key
  fields?: Record<string, string | number>;
}

function isCooledDown(key: string): boolean {
  const last = lastFiredAt.get(key) ?? 0;
  return Date.now() - last >= COOLDOWN_MS;
}

function levelEmoji(level: AlertLevel): string {
  if (level === "CRITICAL") return "🚨";
  if (level === "WARNING")  return "⚠️";
  return "✅";
}

/**
 * Build the webhook body.
 * Auto-detects Discord (has "embeds"), Slack ("blocks"), ntfy.sh, or generic JSON.
 */
function buildBody(p: AlertPayload): string {
  const emoji   = levelEmoji(p.level);
  const ts      = new Date().toISOString();
  const host    = process.env["REPLIT_DEV_DOMAIN"] ?? "replit.app";
  const fieldTxt = p.fields
    ? Object.entries(p.fields).map(([k, v]) => `**${k}:** ${v}`).join("\n")
    : "";

  // Discord webhook format (JSON with "embeds")
  if (WEBHOOK_URL.includes("discord.com/api/webhooks")) {
    const colors: Record<AlertLevel, number> = {
      CRITICAL: 0xef4444,
      WARNING:  0xf59e0b,
      INFO:     0x22c55e,
    };
    return JSON.stringify({
      username:   APP_NAME,
      embeds: [{
        color:       colors[p.level],
        title:       `${emoji} ${p.title}`,
        description: p.message + (fieldTxt ? `\n\n${fieldTxt}` : ""),
        footer:      { text: `${APP_NAME} · ${ts}` },
        fields:      p.fields
          ? Object.entries(p.fields).map(([name, value]) => ({ name, value: String(value), inline: true }))
          : [],
      }],
    });
  }

  // Slack webhook format
  if (WEBHOOK_URL.includes("hooks.slack.com")) {
    return JSON.stringify({
      text: `${emoji} *${p.title}*\n${p.message}${fieldTxt ? `\n${fieldTxt}` : ""}`,
    });
  }

  // ntfy.sh format
  if (WEBHOOK_URL.includes("ntfy.sh")) {
    const priorityMap: Record<AlertLevel, string> = {
      CRITICAL: "urgent",
      WARNING:  "high",
      INFO:     "default",
    };
    return JSON.stringify({
      topic:    WEBHOOK_URL.split("/").pop(),
      title:    `${emoji} ${p.title}`,
      message:  p.message,
      priority: priorityMap[p.level],
      tags:     [p.level.toLowerCase(), "karor-ki-app"],
    });
  }

  // Generic JSON fallback
  return JSON.stringify({
    level:   p.level,
    title:   `${emoji} ${p.title}`,
    message: p.message,
    app:     APP_NAME,
    host,
    fields:  p.fields ?? {},
    time:    ts,
  });
}

/**
 * Fire an alert. Silent on failure — never throws.
 */
export async function fireAlert(p: AlertPayload): Promise<void> {
  if (!WEBHOOK_URL) return;
  if (!isCooledDown(p.key)) return;

  lastFiredAt.set(p.key, Date.now());

  try {
    const body = buildBody(p);
    const r = await fetch(WEBHOOK_URL, {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body,
      signal:  AbortSignal.timeout(8_000),
    });
    if (!r.ok) {
      logger.warn({ status: r.status, key: p.key }, "Alert webhook returned non-2xx");
    } else {
      logger.info({ key: p.key, level: p.level }, "Alert sent");
    }
  } catch (err) {
    logger.warn({ err, key: p.key }, "Alert webhook failed — continuing silently");
  }
}

// ── Pre-built alert helpers ───────────────────────────────────────────────────

export function alertServerStarted(): void {
  void fireAlert({
    level:   "INFO",
    key:     "server:started",
    title:   `${APP_NAME} started`,
    message: "Server process started successfully. If this is unexpected, the app may have restarted after a crash.",
    fields:  {
      Node:   process.version,
      PID:    process.pid,
      Time:   new Date().toISOString(),
    },
  });
}

export function alertCircuitOpen(circuitName: string, failureCount: number): void {
  void fireAlert({
    level:   "CRITICAL",
    key:     `circuit:open:${circuitName}`,
    title:   `Circuit breaker OPEN — ${circuitName}`,
    message: `Upstream service "${circuitName}" is failing. All requests are now served from cache (fail-fast mode). The circuit will attempt recovery in 30 seconds.`,
    fields:  {
      Circuit:  circuitName,
      Failures: failureCount,
    },
  });
}

export function alertCircuitRecovered(circuitName: string): void {
  void fireAlert({
    level:   "INFO",
    key:     `circuit:closed:${circuitName}`,
    title:   `Circuit recovered — ${circuitName}`,
    message: `Upstream service "${circuitName}" is responding again. Circuit closed. Normal operation resumed.`,
    fields:  { Circuit: circuitName },
  });
}

export function alertHighContentFailureRate(inactive: number, total: number): void {
  const pct = total > 0 ? Math.round((inactive / total) * 100) : 0;
  void fireAlert({
    level:   "WARNING",
    key:     "content:high-failure-rate",
    title:   "High content failure rate",
    message: `${pct}% of content videos are inactive. The self-healing bot is replacing them automatically. No manual action needed.`,
    fields:  {
      Inactive: inactive,
      Total:    total,
      "Rate %": pct,
    },
  });
}

export function alertRouteDown(routeName: string, httpCode: number | null): void {
  void fireAlert({
    level:   "CRITICAL",
    key:     `route:down:${routeName}`,
    title:   `App route DOWN — ${routeName}`,
    message: `Health monitor detected that "${routeName}" is not responding. The self-healing system is aware and will attempt recovery.`,
    fields:  {
      Route:    routeName,
      HTTPCode: httpCode ?? "no response",
    },
  });
}

export function alertMemoryPressure(heapUsedMB: number, heapTotalMB: number): void {
  const pct = Math.round((heapUsedMB / heapTotalMB) * 100);
  void fireAlert({
    level:   "WARNING",
    key:     "memory:high",
    title:   "Memory pressure detected",
    message: `Server heap is at ${pct}% capacity (${heapUsedMB} MB / ${heapTotalMB} MB). The app is still running. Consider redeploying if this persists.`,
    fields:  {
      "Heap Used MB":  heapUsedMB,
      "Heap Total MB": heapTotalMB,
      "Percent":       `${pct}%`,
    },
  });
}
