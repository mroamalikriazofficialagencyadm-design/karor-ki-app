/**
 * Shared admin-secret resolver.
 * Checks site_settings.admin_secret_override first (DB-persisted),
 * then falls back to ADMIN_SECRET env var.
 * Uses a 5-minute in-memory cache so every request doesn't hit the DB.
 */
import { pool } from "@workspace/db";
import type { Request, Response } from "express";

const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

let _cached: string | null = null; // null = not yet loaded from DB
let _expiry  = 0;

async function _load(): Promise<void> {
  try {
    const { rows } = await pool.query(
      `SELECT value FROM site_settings WHERE key = 'admin_secret_override' LIMIT 1`,
    );
    _cached = ((rows[0] as { value?: string } | undefined)?.value ?? "").trim();
    _expiry  = Date.now() + CACHE_TTL;
  } catch {
    _cached = "";
    _expiry  = Date.now() + 30_000; // retry in 30 s on DB error
  }
}

/** Pre-loads the DB override — call once at server startup. */
export async function refreshSecretCache(): Promise<void> {
  await _load();
}

/** Returns the active admin secret (DB override > env var). */
export function getAdminSecret(): string {
  if (_cached === null || Date.now() > _expiry) {
    void _load(); // fire-and-forget refresh; next call gets fresh value
  }
  return _cached || process.env["ADMIN_SECRET"] || "";
}

/** Persists a new admin password to site_settings and updates the cache. */
export async function setAdminSecret(newSecret: string): Promise<void> {
  await pool.query(
    `INSERT INTO site_settings (key, value) VALUES ('admin_secret_override', $1)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [newSecret],
  );
  _cached = newSecret;
  _expiry  = Date.now() + CACHE_TTL;
}

/** Returns whether the active secret comes from DB override or env var. */
export function getAdminSecretSource(): "database" | "env" {
  return (_cached && _cached.trim().length > 0) ? "database" : "env";
}

/** Drop-in synchronous requireAdmin guard — uses cached secret. */
export function requireAdmin(req: Request, res: Response): boolean {
  const submitted = String(req.headers["x-admin-secret"] ?? "");
  const actual    = getAdminSecret();
  if (!submitted || !actual || submitted !== actual) {
    res.status(401).json({ error: "Unauthorized" });
    return false;
  }
  return true;
}
