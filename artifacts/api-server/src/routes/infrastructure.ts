/**
 * Server Infrastructure API — /api/admin/infrastructure/*
 *
 * GET    /api/admin/infrastructure/servers         — list all server configs
 * POST   /api/admin/infrastructure/servers         — add a server
 * PUT    /api/admin/infrastructure/servers/:id     — update a server
 * DELETE /api/admin/infrastructure/servers/:id     — remove a server
 * POST   /api/admin/infrastructure/servers/:id/activate   — set as active server
 * POST   /api/admin/infrastructure/health-check    — trigger immediate check on all
 * GET    /api/admin/infrastructure/servers/:id/probe      — probe one server now
 *
 * All routes require X-Admin-Secret header.
 */
import { Router, type Request, type Response, type IRouter } from "express";
import { pool } from "@workspace/db";
import { runHealthChecks, probeServer } from "../lib/health-checker.js";

const router: IRouter = Router();

function requireAdmin(req: Request, res: Response): boolean {
  const secret = req.headers["x-admin-secret"];
  const env    = process.env["ADMIN_SECRET"];
  if (!env || secret !== env) {
    res.status(401).json({ error: "Unauthorized" });
    return false;
  }
  return true;
}

// ── GET /api/admin/infrastructure/servers ────────────────────────────────────
router.get("/admin/infrastructure/servers", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  try {
    const { rows } = await pool.query(
      `SELECT * FROM server_configs ORDER BY role = 'primary' DESC, id ASC`,
    );
    res.json({ servers: rows });
  } catch (err) {
    req.log.error({ err }, "infrastructure/servers GET failed");
    res.status(500).json({ error: "Failed to fetch servers" });
  }
});

// ── POST /api/admin/infrastructure/servers ───────────────────────────────────
router.post("/admin/infrastructure/servers", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const { name, url, role = "backup", notes = "" } = req.body as {
    name?: string; url?: string; role?: string; notes?: string;
  };
  if (!name || !url) {
    res.status(400).json({ error: "name and url are required" }); return;
  }
  const validRoles = ["primary", "backup", "monitor"];
  if (!validRoles.includes(role)) {
    res.status(400).json({ error: `role must be one of: ${validRoles.join(", ")}` }); return;
  }
  try {
    const { rows } = await pool.query(
      `INSERT INTO server_configs (name, url, role, notes)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [name, url, role, notes],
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

  const { name, url, role, notes } = req.body as Partial<{
    name: string; url: string; role: string; notes: string;
  }>;

  try {
    const { rows } = await pool.query(
      `UPDATE server_configs
       SET name       = COALESCE($1, name),
           url        = COALESCE($2, url),
           role       = COALESCE($3, role),
           notes      = COALESCE($4, notes),
           updated_at = NOW()
       WHERE id = $5
       RETURNING *`,
      [name ?? null, url ?? null, role ?? null, notes ?? null, id],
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

// ── POST /api/admin/infrastructure/servers/:id/activate ───────────────────────
router.post("/admin/infrastructure/servers/:id/activate", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const id = parseInt(String(req.params["id"] ?? ""), 10);
  if (isNaN(id)) { res.status(400).json({ error: "invalid id" }); return; }
  try {
    // Deactivate all, then activate the chosen one
    await pool.query(`UPDATE server_configs SET is_active = FALSE`);
    const { rows } = await pool.query(
      `UPDATE server_configs SET is_active = TRUE, updated_at = NOW()
       WHERE id = $1 RETURNING *`,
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
      `SELECT * FROM server_configs ORDER BY role = 'primary' DESC, id ASC`,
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
      `SELECT id, name, url FROM server_configs WHERE id = $1`,
      [id],
    );
    if (rows.length === 0) { res.status(404).json({ error: "Server not found" }); return; }
    const server = rows[0] as { id: number; name: string; url: string };
    const result  = await probeServer(server.url);

    // Persist the latest probe result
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

export default router;
