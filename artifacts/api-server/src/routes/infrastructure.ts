/**
 * Server Infrastructure API — /api/admin/infrastructure/*
 *
 * GET    /api/admin/infrastructure/servers              — list all server configs
 * POST   /api/admin/infrastructure/servers              — add a server
 * PUT    /api/admin/infrastructure/servers/:id          — update a server
 * DELETE /api/admin/infrastructure/servers/:id          — remove a server
 * POST   /api/admin/infrastructure/servers/:id/activate   — set as active (legacy)
 * PUT    /api/admin/infrastructure/servers/:id/toggle      — toggle is_active
 * POST   /api/admin/infrastructure/servers/:id/kill-switch — instant primary switch
 * POST   /api/admin/infrastructure/health-check            — run health check on all
 * GET    /api/admin/infrastructure/servers/:id/probe       — probe one server now
 * GET    /api/admin/infrastructure/routing               — get routing config
 * PUT    /api/admin/infrastructure/routing               — save routing config
 * GET    /api/admin/infrastructure/stats                 — per-server traffic & revenue
 *
 * All routes require X-Admin-Secret header.
 */
import { Router, type Request, type Response, type IRouter } from "express";
import { pool } from "@workspace/db";
import { runHealthChecks, probeServer, getHealthCheckerStatus } from "../lib/health-checker.js";
import { getOrchestratorStatus } from "../lib/server-orchestrator.js";
import { getAdminSecret } from "../lib/admin-secret.js";
import { testSshConnection, runDeployCommand } from "../lib/vps-ssh.js";

const router: IRouter = Router();

function requireAdmin(req: Request, res: Response): boolean {
  const secret = getAdminSecret();
  if (!secret || req.headers["x-admin-secret"] !== secret) {
    res.status(401).json({ error: "Unauthorized" });
    return false;
  }
  return true;
}

// ── GET /api/admin/infrastructure/servers ─────────────────────────────────────
router.get("/admin/infrastructure/servers", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  try {
    const { rows } = await pool.query(
      `SELECT id, name, url, role, is_active, health_status, response_time_ms,
              consecutive_failures, last_check_at, notes,
              provider, type, api_key, app_link, capacity, priority,
              total_requests, revenue_usd, created_at, updated_at
       FROM server_configs
       ORDER BY priority ASC, role = 'primary' DESC, id ASC`,
    );
    // Mask API keys — only expose last 4 chars
    const masked = rows.map((r: Record<string, unknown>) => ({
      ...r,
      api_key: typeof r.api_key === "string" && r.api_key.length > 4
        ? "•".repeat(r.api_key.length - 4) + r.api_key.slice(-4)
        : r.api_key,
    }));
    res.json({ servers: masked });
  } catch (err) {
    req.log.error({ err }, "infrastructure/servers GET failed");
    res.status(500).json({ error: "Failed to fetch servers" });
  }
});

// ── POST /api/admin/infrastructure/servers ────────────────────────────────────
router.post("/admin/infrastructure/servers", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const {
    name, url, role = "backup", notes = "",
    provider = "", type = "free", api_key = "", app_link = "",
    capacity = 1000, priority = 10,
  } = req.body as {
    name?: string; url?: string; role?: string; notes?: string;
    provider?: string; type?: string; api_key?: string; app_link?: string;
    capacity?: number; priority?: number;
  };

  if (!name?.trim() || !url?.trim()) {
    res.status(400).json({ error: "name and url are required" }); return;
  }
  const validRoles = ["primary", "backup", "monitor"];
  if (!validRoles.includes(role)) {
    res.status(400).json({ error: `role must be one of: ${validRoles.join(", ")}` }); return;
  }

  try {
    const { rows } = await pool.query(
      `INSERT INTO server_configs
         (name, url, role, notes, provider, type, api_key, app_link, capacity, priority)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       RETURNING *`,
      [name.trim(), url.trim(), role, notes, provider, type, api_key, app_link, capacity, priority],
    );
    res.status(201).json({ server: rows[0] });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("unique") || msg.includes("duplicate")) {
      res.status(409).json({ error: "A server with that URL already exists" }); return;
    }
    req.log.error({ err }, "infrastructure/servers POST failed");
    res.status(500).json({ error: "Failed to add server" });
  }
});

// ── PUT /api/admin/infrastructure/servers/:id ─────────────────────────────────
router.put("/admin/infrastructure/servers/:id", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const id = parseInt(String(req.params["id"] ?? ""), 10);
  if (isNaN(id)) { res.status(400).json({ error: "invalid id" }); return; }

  const { name, url, role, notes, provider, type, api_key, app_link, capacity, priority } =
    req.body as Partial<{
      name: string; url: string; role: string; notes: string;
      provider: string; type: string; api_key: string; app_link: string;
      capacity: number; priority: number;
    }>;

  try {
    const { rows } = await pool.query(
      `UPDATE server_configs
       SET name       = COALESCE($1,  name),
           url        = COALESCE($2,  url),
           role       = COALESCE($3,  role),
           notes      = COALESCE($4,  notes),
           provider   = COALESCE($5,  provider),
           type       = COALESCE($6,  type),
           api_key    = COALESCE($7,  api_key),
           app_link   = COALESCE($8,  app_link),
           capacity   = COALESCE($9,  capacity),
           priority   = COALESCE($10, priority),
           updated_at = NOW()
       WHERE id = $11
       RETURNING *`,
      [name ?? null, url ?? null, role ?? null, notes ?? null,
       provider ?? null, type ?? null, api_key ?? null, app_link ?? null,
       capacity ?? null, priority ?? null, id],
    );
    if (rows.length === 0) { res.status(404).json({ error: "Server not found" }); return; }
    res.json({ server: rows[0] });
  } catch (err) {
    req.log.error({ err }, "infrastructure/servers PUT failed");
    res.status(500).json({ error: "Failed to update server" });
  }
});

// ── DELETE /api/admin/infrastructure/servers/:id ──────────────────────────────
router.delete("/admin/infrastructure/servers/:id", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const id = parseInt(String(req.params["id"] ?? ""), 10);
  if (isNaN(id)) { res.status(400).json({ error: "invalid id" }); return; }
  try {
    await pool.query(`DELETE FROM server_configs WHERE id = $1`, [id]);
    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, "infrastructure/servers DELETE failed");
    res.status(500).json({ error: "Failed to delete server" });
  }
});

// ── PUT /api/admin/infrastructure/servers/:id/toggle — toggle is_active ────────
router.put("/admin/infrastructure/servers/:id/toggle", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const id = parseInt(String(req.params["id"] ?? ""), 10);
  if (isNaN(id)) { res.status(400).json({ error: "invalid id" }); return; }
  try {
    const { rows } = await pool.query(
      `UPDATE server_configs
       SET is_active = NOT is_active, updated_at = NOW()
       WHERE id = $1 RETURNING id, name, is_active`,
      [id],
    );
    if (rows.length === 0) { res.status(404).json({ error: "Server not found" }); return; }
    res.json({ ok: true, server: rows[0] });
  } catch (err) {
    req.log.error({ err }, "infrastructure/toggle failed");
    res.status(500).json({ error: "Failed to toggle server" });
  }
});

// ── POST /api/admin/infrastructure/servers/:id/kill-switch ────────────────────
// Instantly promotes this server to primary, demotes the old primary to backup.
router.post("/admin/infrastructure/servers/:id/kill-switch", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const id = parseInt(String(req.params["id"] ?? ""), 10);
  if (isNaN(id)) { res.status(400).json({ error: "invalid id" }); return; }
  try {
    await pool.query(`UPDATE server_configs SET role = 'backup',  updated_at = NOW() WHERE role = 'primary'`);
    const { rows } = await pool.query(
      `UPDATE server_configs
       SET role = 'primary', is_active = TRUE, updated_at = NOW()
       WHERE id = $1 RETURNING *`,
      [id],
    );
    if (rows.length === 0) { res.status(404).json({ error: "Server not found" }); return; }
    req.log.info({ serverId: id }, "Kill switch activated — new primary server");
    res.json({ ok: true, primary: rows[0], message: `Traffic switched to ${(rows[0] as { name: string }).name}` });
  } catch (err) {
    req.log.error({ err }, "infrastructure/kill-switch failed");
    res.status(500).json({ error: "Kill switch failed" });
  }
});

// ── POST /api/admin/infrastructure/servers/:id/activate (legacy) ──────────────
router.post("/admin/infrastructure/servers/:id/activate", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const id = parseInt(String(req.params["id"] ?? ""), 10);
  if (isNaN(id)) { res.status(400).json({ error: "invalid id" }); return; }
  try {
    await pool.query(`UPDATE server_configs SET is_active = FALSE`);
    const { rows } = await pool.query(
      `UPDATE server_configs SET is_active = TRUE, updated_at = NOW() WHERE id = $1 RETURNING *`,
      [id],
    );
    if (rows.length === 0) { res.status(404).json({ error: "Server not found" }); return; }
    res.json({ ok: true, active: rows[0] });
  } catch (err) {
    req.log.error({ err }, "infrastructure/activate failed");
    res.status(500).json({ error: "Failed to activate server" });
  }
});

// ── POST /api/admin/infrastructure/health-check ───────────────────────────────
router.post("/admin/infrastructure/health-check", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  try {
    await runHealthChecks();
    const { rows } = await pool.query(
      `SELECT * FROM server_configs ORDER BY priority ASC, role = 'primary' DESC, id ASC`,
    );
    res.json({ ok: true, servers: rows });
  } catch (err) {
    req.log.error({ err }, "infrastructure/health-check failed");
    res.status(500).json({ error: "Health check failed" });
  }
});

// ── GET /api/admin/infrastructure/servers/:id/probe ───────────────────────────
router.get("/admin/infrastructure/servers/:id/probe", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const id = parseInt(String(req.params["id"] ?? ""), 10);
  if (isNaN(id)) { res.status(400).json({ error: "invalid id" }); return; }
  try {
    const { rows } = await pool.query(
      `SELECT id, name, url FROM server_configs WHERE id = $1`, [id],
    );
    if (rows.length === 0) { res.status(404).json({ error: "Server not found" }); return; }
    const server = rows[0] as { id: number; name: string; url: string };
    const result  = await probeServer(server.url);
    await pool.query(
      `UPDATE server_configs
       SET health_status = $1, response_time_ms = $2,
           consecutive_failures = CASE WHEN $1 = 'offline' THEN consecutive_failures + 1 ELSE 0 END,
           last_check_at = NOW(), updated_at = NOW()
       WHERE id = $3`,
      [result.status, result.responseTimeMs, id],
    );
    res.json({ server: server.name, ...result });
  } catch (err) {
    req.log.error({ err }, "infrastructure/probe failed");
    res.status(500).json({ error: "Probe failed" });
  }
});

// ── GET /api/admin/infrastructure/routing — get routing config ────────────────
router.get("/admin/infrastructure/routing", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  try {
    const { rows } = await pool.query(`SELECT * FROM server_routing_config WHERE id = 1`);
    res.json({ config: rows[0] ?? {} });
  } catch (err) {
    req.log.error({ err }, "infrastructure/routing GET failed");
    res.status(500).json({ error: "Failed to fetch routing config" });
  }
});

// ── PUT /api/admin/infrastructure/routing — save routing config ───────────────
router.put("/admin/infrastructure/routing", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const { strategy, auto_failover, traffic_threshold, cost_optimization, notes } =
    req.body as Partial<{
      strategy: string; auto_failover: boolean;
      traffic_threshold: number; cost_optimization: boolean; notes: string;
    }>;

  const validStrategies = ["free_first", "premium_first", "round_robin", "least_latency"];
  if (strategy && !validStrategies.includes(strategy)) {
    res.status(400).json({ error: `strategy must be one of: ${validStrategies.join(", ")}` }); return;
  }

  try {
    const { rows } = await pool.query(
      `UPDATE server_routing_config
       SET strategy          = COALESCE($1, strategy),
           auto_failover     = COALESCE($2, auto_failover),
           traffic_threshold = COALESCE($3, traffic_threshold),
           cost_optimization = COALESCE($4, cost_optimization),
           notes             = COALESCE($5, notes),
           updated_at        = NOW()
       WHERE id = 1 RETURNING *`,
      [strategy ?? null, auto_failover ?? null, traffic_threshold ?? null,
       cost_optimization ?? null, notes ?? null],
    );
    res.json({ ok: true, config: rows[0] });
  } catch (err) {
    req.log.error({ err }, "infrastructure/routing PUT failed");
    res.status(500).json({ error: "Failed to save routing config" });
  }
});

// ── GET /api/admin/infrastructure/orchestrator — load-balancer status ────────
router.get("/admin/infrastructure/orchestrator", (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  res.json(getOrchestratorStatus());
});

// ── GET /api/admin/infrastructure/health-cache — in-memory cache with CPU/RAM ─
router.get("/admin/infrastructure/health-cache", (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  res.json(getHealthCheckerStatus());
});

// ═══════════════════════════════════════════════════════════════════════════════
// VPS / External Server Management
// ═══════════════════════════════════════════════════════════════════════════════

// ── GET /api/admin/infrastructure/vps — list all VPS configs (SSH key masked) ─
router.get("/admin/infrastructure/vps", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  try {
    const { rows } = await pool.query(`
      SELECT id, label, ip, port, username,
             CASE WHEN ssh_key      IS NOT NULL THEN '••••••••' ELSE NULL END AS ssh_key,
             CASE WHEN ssh_password IS NOT NULL THEN '••••'     ELSE NULL END AS ssh_password,
             deploy_path, deploy_command, health_url,
             is_active, is_routed_live, last_status,
             last_tested_at, last_deployed_at, deploy_log, notes, created_at
      FROM vps_configs ORDER BY created_at DESC
    `);
    res.json({ vps: rows });
  } catch (err) {
    req.log.error({ err }, "infrastructure/vps GET failed");
    res.status(500).json({ error: "Failed to fetch VPS configs" });
  }
});

// ── POST /api/admin/infrastructure/vps — create a new VPS config ─────────────
router.post("/admin/infrastructure/vps", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  try {
    const {
      label, ip,
      port = "22", username = "root",
      ssh_key, ssh_password,
      deploy_path = "/app",
      deploy_command, health_url, notes,
    } = req.body as Record<string, string | undefined>;

    if (!label || !ip) {
      res.status(400).json({ error: "label and ip are required" }); return;
    }

    const { rows } = await pool.query(`
      INSERT INTO vps_configs
        (label, ip, port, username, ssh_key, ssh_password,
         deploy_path, deploy_command, health_url, notes)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      RETURNING id, label, ip, port, username,
                deploy_path, deploy_command, health_url,
                is_active, is_routed_live, last_status, notes, created_at
    `, [label, ip, port, username,
        ssh_key || null, ssh_password || null,
        deploy_path, deploy_command || null, health_url || null, notes || null]);

    res.json({ ok: true, vps: rows[0] });
  } catch (err) {
    req.log.error({ err }, "infrastructure/vps POST failed");
    res.status(500).json({ error: "Failed to create VPS config" });
  }
});

// ── PUT /api/admin/infrastructure/vps/:id — update a VPS config ──────────────
router.put("/admin/infrastructure/vps/:id", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  try {
    const id = parseInt(String(req.params["id"] ?? "0"), 10);
    const {
      label, ip, port, username,
      ssh_key, ssh_password,
      deploy_path, deploy_command, health_url,
      is_active, notes,
    } = req.body as Record<string, unknown>;

    await pool.query(`
      UPDATE vps_configs SET
        label          = COALESCE($1,  label),
        ip             = COALESCE($2,  ip),
        port           = COALESCE($3,  port),
        username       = COALESCE($4,  username),
        ssh_key        = CASE WHEN $5::text IS NOT NULL THEN $5::text ELSE ssh_key        END,
        ssh_password   = CASE WHEN $6::text IS NOT NULL THEN $6::text ELSE ssh_password   END,
        deploy_path    = COALESCE($7,  deploy_path),
        deploy_command = COALESCE($8,  deploy_command),
        health_url     = COALESCE($9,  health_url),
        is_active      = COALESCE($10, is_active),
        notes          = COALESCE($11, notes),
        updated_at     = NOW()
      WHERE id = $12
    `, [label ?? null, ip ?? null, port ?? null, username ?? null,
        ssh_key ?? null, ssh_password ?? null,
        deploy_path ?? null, deploy_command ?? null,
        health_url ?? null, is_active ?? null, notes ?? null, id]);

    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, "infrastructure/vps PUT failed");
    res.status(500).json({ error: "Failed to update VPS config" });
  }
});

// ── DELETE /api/admin/infrastructure/vps/:id — remove a VPS config ───────────
router.delete("/admin/infrastructure/vps/:id", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  try {
    await pool.query("DELETE FROM vps_configs WHERE id = $1", [parseInt(String(req.params["id"] ?? "0"), 10)]);
    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, "infrastructure/vps DELETE failed");
    res.status(500).json({ error: "Failed to delete VPS config" });
  }
});

// ── POST /api/admin/infrastructure/vps/:id/test — SSH connectivity check ──────
router.post("/admin/infrastructure/vps/:id/test", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  try {
    const id = parseInt(String(req.params["id"] ?? "0"), 10);
    const { rows } = await pool.query("SELECT * FROM vps_configs WHERE id = $1", [id]);
    if (!rows[0]) { res.status(404).json({ error: "VPS not found" }); return; }

    const vps = rows[0] as Record<string, string | null>;
    const result = await testSshConnection({
      ip:          vps["ip"]!,
      port:        parseInt(vps["port"] ?? "22", 10),
      username:    vps["username"] ?? "root",
      sshKey:      vps["ssh_key"],
      sshPassword: vps["ssh_password"],
    });

    await pool.query(
      "UPDATE vps_configs SET last_status=$1, last_tested_at=NOW(), updated_at=NOW() WHERE id=$2",
      [result.ok ? "connected" : "failed", id],
    );

    res.json({ ok: result.ok, output: result.output, durationMs: result.durationMs });
  } catch (err) {
    req.log.error({ err }, "infrastructure/vps/test failed");
    res.status(500).json({ error: "SSH test failed" });
  }
});

// ── POST /api/admin/infrastructure/vps/:id/deploy — run deploy command ────────
router.post("/admin/infrastructure/vps/:id/deploy", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  try {
    const id = parseInt(String(req.params["id"] ?? "0"), 10);
    const { rows } = await pool.query("SELECT * FROM vps_configs WHERE id = $1", [id]);
    if (!rows[0]) { res.status(404).json({ error: "VPS not found" }); return; }

    const vps = rows[0] as Record<string, string | null>;
    if (!vps["deploy_command"]) {
      res.status(400).json({ error: "No deploy command configured for this VPS" }); return;
    }

    await pool.query(
      "UPDATE vps_configs SET last_status='deploying', updated_at=NOW() WHERE id=$1", [id],
    );

    const result = await runDeployCommand({
      ip:          vps["ip"]!,
      port:        parseInt(vps["port"] ?? "22", 10),
      username:    vps["username"] ?? "root",
      sshKey:      vps["ssh_key"],
      sshPassword: vps["ssh_password"],
    }, vps["deploy_command"]);

    await pool.query(
      `UPDATE vps_configs
       SET last_status=$1, last_deployed_at=NOW(), deploy_log=$2, updated_at=NOW()
       WHERE id=$3`,
      [result.ok ? "connected" : "failed", result.output.slice(0, 4000), id],
    );

    res.json({ ok: result.ok, output: result.output, durationMs: result.durationMs });
  } catch (err) {
    req.log.error({ err }, "infrastructure/vps/deploy failed");
    res.status(500).json({ error: "Deploy failed" });
  }
});

// ── PUT /api/admin/infrastructure/vps/:id/route — toggle live routing ─────────
// Enabling routing on one VPS clears it on all others (single-active model).
router.put("/admin/infrastructure/vps/:id/route", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  try {
    const id     = parseInt(String(req.params["id"] ?? "0"), 10);
    const routed = Boolean((req.body as { routed?: boolean }).routed);

    if (routed) {
      await pool.query("UPDATE vps_configs SET is_routed_live=false, is_active=false, updated_at=NOW()");
    }
    await pool.query(
      "UPDATE vps_configs SET is_routed_live=$1, is_active=$2, updated_at=NOW() WHERE id=$3",
      [routed, routed, id],
    );

    res.json({ ok: true, routed });
  } catch (err) {
    req.log.error({ err }, "infrastructure/vps/route failed");
    res.status(500).json({ error: "Failed to update routing" });
  }
});

// ── GET /api/admin/infrastructure/diagnostic — server health diagnostic report ─
router.get("/admin/infrastructure/diagnostic", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  try {
    const { rows } = await pool.query(`
      SELECT id, name, url, role, is_active, health_status,
             response_time_ms, consecutive_failures, last_check_at, capacity, priority
      FROM server_configs ORDER BY priority ASC, id ASC
    `);

    type SRow = {
      id: number; name: string; url: string; role: string;
      is_active: boolean; health_status: string;
      response_time_ms: number | null; consecutive_failures: number;
      last_check_at: string | null; capacity: number; priority: number;
    };
    const servers = rows as SRow[];
    const now = Date.now();

    const offline   = servers.filter(s => s.health_status === "offline");
    const degraded  = servers.filter(s => s.health_status === "degraded");
    const overloaded = servers.filter(s => s.response_time_ms != null && s.response_time_ms > 2000);
    const stale     = servers.filter(s => !s.last_check_at || now - new Date(s.last_check_at).getTime() > 15 * 60 * 1000);
    const online    = servers.filter(s => s.health_status === "online");

    const recommendations: string[] = [];
    if (offline.length > 0)
      recommendations.push(`🔴 ${offline.length} server(s) offline: ${offline.map(s => s.name).join(", ")} — check connectivity or restart the service.`);
    if (degraded.length > 0)
      recommendations.push(`🟡 ${degraded.length} server(s) degraded: ${degraded.map(s => s.name).join(", ")} — monitor closely, consider failover.`);
    if (overloaded.length > 0)
      recommendations.push(`⚡ ${overloaded.length} server(s) high latency (>2s): ${overloaded.map(s => `${s.name} (${s.response_time_ms}ms)`).join(", ")} — consider scaling up or load balancing.`);
    if (stale.length > 0)
      recommendations.push(`⏱ ${stale.length} server(s) not checked in 15+ min — health checker may be paused or misconfigured.`);
    if (!servers.find(s => s.is_active && s.role === "primary"))
      recommendations.push(`⚠️ No active primary server detected — verify server configuration in Inventory.`);
    if (recommendations.length === 0)
      recommendations.push(`✅ All ${servers.length} servers are healthy. No action required.`);

    res.json({
      reportGeneratedAt: new Date().toISOString(),
      summary: {
        total: servers.length, online: online.length,
        offline: offline.length, degraded: degraded.length,
        overloaded: overloaded.length, stale: stale.length,
        scaleNeeded: overloaded.length > 0 || offline.length > 0,
      },
      offlineServers:   offline.map(s => ({ id: s.id, name: s.name, url: s.url, failures: s.consecutive_failures })),
      degradedServers:  degraded.map(s => ({ id: s.id, name: s.name, url: s.url, responseTimeMs: s.response_time_ms })),
      overloadedServers:overloaded.map(s => ({ id: s.id, name: s.name, url: s.url, responseTimeMs: s.response_time_ms })),
      recommendations,
    });
  } catch (err) {
    req.log.error({ err }, "infrastructure/diagnostic failed");
    res.status(500).json({ error: "Failed to generate diagnostic report" });
  }
});

// ── GET /api/admin/infrastructure/stats — per-server traffic & revenue ────────
router.get("/admin/infrastructure/stats", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  try {
    const { rows } = await pool.query(
      `SELECT id, name, provider, type, role, is_active, health_status,
              total_requests, revenue_usd, response_time_ms, capacity,
              consecutive_failures, last_check_at
       FROM server_configs
       ORDER BY total_requests DESC`,
    );
    const totalRequests = rows.reduce((s, r) => s + Number((r as { total_requests: string }).total_requests ?? 0), 0);
    const totalRevenue  = rows.reduce((s, r) => s + parseFloat(String((r as { revenue_usd: string }).revenue_usd ?? 0)), 0);
    res.json({ servers: rows, totalRequests, totalRevenue: totalRevenue.toFixed(2) });
  } catch (err) {
    req.log.error({ err }, "infrastructure/stats GET failed");
    res.status(500).json({ error: "Failed to fetch stats" });
  }
});

export default router;
