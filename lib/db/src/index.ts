import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

export const pool = new Pool({
  connectionString:            process.env.DATABASE_URL,
  // Connection pool tuning for high-concurrency production workloads
  max:                         20,      // Max simultaneous PG connections
  idleTimeoutMillis:           30_000,  // Close idle connections after 30s
  connectionTimeoutMillis:     5_000,   // Fail fast if pool exhausted (5s)
  keepAlive:                   true,    // TCP keepalive — prevents silent drops
  keepAliveInitialDelayMillis: 10_000,  // Send first keepalive after 10s idle
  allowExitOnIdle:             false,   // Don't exit process on pool idle
});
export const db = drizzle(pool, { schema });

export * from "./schema";
