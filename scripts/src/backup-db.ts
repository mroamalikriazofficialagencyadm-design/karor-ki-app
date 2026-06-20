/**
 * backup-db.ts — Full PostgreSQL database backup to timestamped JSON files.
 *
 * Usage:
 *   pnpm --filter @workspace/scripts run backup-db
 *
 * Output:
 *   backups/YYYY-MM-DDTHH-MM-SS/
 *     manifest.json       — table list, row counts, backup metadata
 *     <table_name>.json   — all rows from each table
 *
 * This script requires only DATABASE_URL. It does NOT need drizzle or any
 * schema knowledge — it introspects the live database directly.
 *
 * Safe to run against production at any time (read-only SELECT queries).
 */
import pg from "pg";
import fs from "node:fs";
import path from "node:path";

const { Pool } = pg;

const DATABASE_URL = process.env["DATABASE_URL"];
if (!DATABASE_URL) {
  console.error("❌  DATABASE_URL environment variable is required.");
  console.error("    Set it in your shell: export DATABASE_URL=postgres://...");
  process.exit(1);
}

const pool = new Pool({ connectionString: DATABASE_URL, max: 3 });

async function main() {
  const client = await pool.connect();
  const startedAt = new Date();
  const ts = startedAt.toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const backupDir = path.join(process.cwd(), "backups", ts);

  console.log(`\n🗄️  Karor Ki App — Database Backup`);
  console.log(`   Timestamp : ${startedAt.toISOString()}`);
  console.log(`   Target dir: ${backupDir}\n`);

  fs.mkdirSync(backupDir, { recursive: true });

  try {
    // ── 1. Discover all user tables (public schema) ────────────────────────
    const tablesResult = await client.query<{ table_name: string }>(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_type  = 'BASE TABLE'
       ORDER BY table_name`,
    );
    const tables = tablesResult.rows.map((r) => r.table_name);
    console.log(`   Found ${tables.length} tables: ${tables.join(", ")}\n`);

    // ── 2. Dump each table to its own JSON file ────────────────────────────
    const manifest: Array<{ table: string; rows: number; file: string }> = [];

    for (const table of tables) {
      process.stdout.write(`   ↓ ${table.padEnd(40)}`);
      const { rows, rowCount } = await client.query(`SELECT * FROM "${table}"`);
      const file = `${table}.json`;
      fs.writeFileSync(
        path.join(backupDir, file),
        JSON.stringify(rows, null, 2),
        "utf8",
      );
      console.log(`${String(rowCount ?? 0).padStart(6)} rows`);
      manifest.push({ table, rows: rowCount ?? 0, file });
    }

    // ── 3. Write manifest ────────────────────────────────────────────────────
    const manifestData = {
      app:           "Karor Ki App",
      backupVersion: "1.0",
      createdAt:     startedAt.toISOString(),
      completedAt:   new Date().toISOString(),
      totalTables:   tables.length,
      totalRows:     manifest.reduce((s, t) => s + t.rows, 0),
      tables:        manifest,
    };
    fs.writeFileSync(
      path.join(backupDir, "manifest.json"),
      JSON.stringify(manifestData, null, 2),
      "utf8",
    );

    // ── 4. Summary ────────────────────────────────────────────────────────────
    const totalRows = manifest.reduce((s, t) => s + t.rows, 0);
    const dirSize = getDirSizeKb(backupDir);

    console.log(`\n✅  Backup complete!`);
    console.log(`   Tables : ${tables.length}`);
    console.log(`   Rows   : ${totalRows.toLocaleString()}`);
    console.log(`   Size   : ~${dirSize} KB`);
    console.log(`   Saved  : ${backupDir}\n`);
    console.log(`   💡  Download the backups/ folder to keep a local copy.`);
    console.log(`       In Replit: right-click "backups" folder → Download as ZIP\n`);
  } finally {
    client.release();
    await pool.end();
  }
}

function getDirSizeKb(dir: string): number {
  const files = fs.readdirSync(dir);
  let bytes = 0;
  for (const f of files) {
    bytes += fs.statSync(path.join(dir, f)).size;
  }
  return Math.round(bytes / 1024);
}

main().catch((err) => {
  console.error("❌  Backup failed:", err);
  process.exit(1);
});
