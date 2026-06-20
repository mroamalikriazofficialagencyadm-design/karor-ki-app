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
