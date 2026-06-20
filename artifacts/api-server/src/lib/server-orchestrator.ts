/**
 * Server Orchestrator — load-balancing selection logic.
 *
 * Reads the in-memory health cache (updated every 2 min + 30 s auto-recovery)
 * and decides which server should receive traffic based on:
 *   1. Health status:  online > degraded > offline (offline excluded)
 *   2. Resource load:  CPU/RAM < 80% preferred over overloaded servers
 *   3. Response time:  lowest latency wins when status/resources are equal
 *   4. Active flag:    only is_active servers are eligible
 *
 * Used by the /api/admin/infrastructure/orchestrator admin endpoint.
 */
import { getHealthCheckerStatus, type ServerHealthEntry } from "./health-checker.js";

const CPU_RAM_THRESHOLD = 80;

export interface OrchestratorDecision {
  selectedServer:  ServerHealthEntry | null;
  reason:          string;
  overloaded:      string[];   // server names with CPU/RAM > 80%
  pendingRecovery: string[];   // server names with a 30 s retry in flight
  onlineCount:     number;
  degradedCount:   number;
  offlineCount:    number;
  totalServers:    number;
  lastCheckedAt:   string | null;
  probeGeneration: number;
  autoFailoverEnabled: boolean;
}

function isOverloaded(s: ServerHealthEntry): boolean {
  return (s.cpuPercent ?? 0) > CPU_RAM_THRESHOLD || (s.ramPercent ?? 0) > CPU_RAM_THRESHOLD;
}

/** Pick the best server to receive traffic right now. */
export function getBestServer(servers: ServerHealthEntry[]): { server: ServerHealthEntry | null; reason: string } {
  const active = servers.filter(s => s.isActive && s.status !== "offline" && s.status !== "unknown");

  if (active.length === 0) {
    return { server: null, reason: "no active servers online" };
  }

  // Tier 1: online + not overloaded
  const tier1 = active.filter(s => s.status === "online" && !isOverloaded(s));
  if (tier1.length > 0) {
    const best = tier1.sort((a, b) => a.responseTimeMs - b.responseTimeMs)[0]!;
    return { server: best, reason: `fastest healthy server (${best.responseTimeMs} ms)` };
  }

  // Tier 2: online but overloaded
  const tier2 = active.filter(s => s.status === "online");
  if (tier2.length > 0) {
    const best = tier2.sort((a, b) => a.responseTimeMs - b.responseTimeMs)[0]!;
    return { server: best, reason: `online (overloaded, no healthy alternative)` };
  }

  // Tier 3: degraded + not overloaded
  const tier3 = active.filter(s => s.status === "degraded" && !isOverloaded(s));
  if (tier3.length > 0) {
    const best = tier3.sort((a, b) => a.responseTimeMs - b.responseTimeMs)[0]!;
    return { server: best, reason: `degraded (best available)` };
  }

  // Tier 4: anything still active
  const best = active.sort((a, b) => a.responseTimeMs - b.responseTimeMs)[0]!;
  return { server: best, reason: `last resort — all active servers degraded/overloaded` };
}

/** Full orchestrator status for the admin API. */
export function getOrchestratorStatus(): OrchestratorDecision {
  const { servers, lastCheckedAt, probeGeneration } = getHealthCheckerStatus();

  const { server: selectedServer, reason } = getBestServer(servers);

  return {
    selectedServer,
    reason,
    overloaded:      servers.filter(isOverloaded).map(s => s.name),
    pendingRecovery: servers.filter(s => s.hasPendingRetry).map(s => s.name),
    onlineCount:     servers.filter(s => s.status === "online").length,
    degradedCount:   servers.filter(s => s.status === "degraded").length,
    offlineCount:    servers.filter(s => s.status === "offline").length,
    totalServers:    servers.length,
    lastCheckedAt,
    probeGeneration,
    autoFailoverEnabled: true,
  };
}
