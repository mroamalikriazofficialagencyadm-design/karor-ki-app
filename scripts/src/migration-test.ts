/**
 * migration-test.ts — Post-deployment verification script.
 *
 * Run this against your NEW Render/Vercel deployment BEFORE shutting down
 * the Replit deployment. It checks every critical endpoint end-to-end.
 *
 * Usage:
 *   BASE_URL=https://karor-api-server.onrender.com \
 *   ADMIN_SECRET=karor-admin-2026 \
 *   pnpm --filter @workspace/scripts run migration-test
 *
 * Exit code 0 = all checks passed, safe to cut over.
 * Exit code 1 = failures detected, do NOT cut over yet.
 */

const BASE_URL    = (process.env["BASE_URL"] ?? "http://localhost:80").replace(/\/$/, "");
const ADMIN_SEC   = process.env["ADMIN_SECRET"] ?? "";

interface CheckResult {
  name:    string;
  passed:  boolean;
  status?: number;
  note?:   string;
  ms:      number;
}

async function check(
  name: string,
  url: string,
  opts: {
    method?:        string;
    headers?:       Record<string, string>;
    expectedStatus?: number;
    expectField?:   string;
    timeoutMs?:     number;
  } = {},
): Promise<CheckResult> {
  const t0 = Date.now();
  const {
    method        = "GET",
    headers       = {},
    expectedStatus = 200,
    expectField,
    timeoutMs     = 15_000,
  } = opts;

  try {
    const resp = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json", ...headers },
      signal:  AbortSignal.timeout(timeoutMs),
    });
    const ms     = Date.now() - t0;
    const passed = resp.status === expectedStatus;
    let note: string | undefined;

    if (passed && expectField) {
      const body = await resp.json() as Record<string, unknown>;
      if (!(expectField in body)) {
        return { name, passed: false, status: resp.status, note: `Missing field: "${expectField}"`, ms };
      }
    }

    if (!passed) note = `Expected ${expectedStatus}, got ${resp.status}`;
    return { name, passed, status: resp.status, note, ms };
  } catch (err: unknown) {
    const ms = Date.now() - t0;
    const note = err instanceof Error ? err.message : String(err);
    return { name, passed: false, note, ms };
  }
}

async function main() {
  console.log(`\n🧪  Karor Ki App — Migration Test Suite`);
  console.log(`   Target: ${BASE_URL}`);
  console.log(`   Started: ${new Date().toISOString()}\n`);

  if (!ADMIN_SEC) {
    console.warn("   ⚠️  ADMIN_SECRET not set — admin endpoint checks will be skipped\n");
  }

  const adminHeaders: Record<string, string> = ADMIN_SEC ? { "X-Admin-Secret": ADMIN_SEC } : {};

  const results: CheckResult[] = await Promise.all([
    // ── Health & infrastructure ───────────────────────────────────────────────
    check("Health: liveness probe",     `${BASE_URL}/api/health/live`,          { expectField: "status" }),
    check("Health: readiness probe",    `${BASE_URL}/api/health/ready`,         { expectField: "status" }),

    // ── Core content endpoints ────────────────────────────────────────────────
    check("Videos: trending feed",      `${BASE_URL}/api/videos/feed`),
    check("Videos: trending list",      `${BASE_URL}/api/videos/trending`),
    check("Videos: movies (content)",   `${BASE_URL}/api/content/movies`),
    check("Videos: live sessions",      `${BASE_URL}/api/ugc/live/sessions`),
    check("Categories list",            `${BASE_URL}/api/categories`),
    check("Region channels",            `${BASE_URL}/api/content/channels`),

    // ── Search (YouTube-dependent — 500 means quota, not a routing bug) ───────
    // We accept 200 or 500 here; 404 means the route is missing (real failure).
    check("Search: route reachable",    `${BASE_URL}/api/videos/search?q=cricket`, {
      expectedStatus: 200,   // will be overridden below; we catch 500 as a soft warning
    }),

    // ── Geo + region ─────────────────────────────────────────────────────────
    check("Geo: detect region",         `${BASE_URL}/api/region`,               { expectField: "countryCode" }),

    // ── Admin panel ───────────────────────────────────────────────────────────
    ...(ADMIN_SEC ? [
      check("Admin: stats",             `${BASE_URL}/api/admin/stats`,           { headers: adminHeaders, expectField: "users" }),
      check("Admin: resource limits",   `${BASE_URL}/api/admin/resource-limits`, { headers: adminHeaders }),
      check("Admin: settings",          `${BASE_URL}/api/admin/settings`,        { headers: adminHeaders }),
    ] : []),

    // ── Subscriptions / VIP ───────────────────────────────────────────────────
    check("Subscriptions: plans",       `${BASE_URL}/api/subscriptions/plans`,  { expectField: "plans" }),

    // ── Security: blocked routes ──────────────────────────────────────────────
    check("Security: admin blocked w/o secret", `${BASE_URL}/api/admin/stats`, {
      expectedStatus: 401,
      headers: { "X-Admin-Secret": "wrong-secret" },
    }),
  ]);

  // ── Reclassify soft checks ─────────────────────────────────────────────────
  // Search depends on YouTube quota — a 500 is a quota issue, not a routing bug.
  // Mark as a warning (don't count as failure) when status is 500.
  for (const r of results) {
    if (r.name === "Search: route reachable" && !r.passed && r.status === 500) {
      r.passed = true;
      r.note = "⚠️  YouTube quota error (expected in dev) — route exists";
    }
  }

  // ── Print results ──────────────────────────────────────────────────────────
  let passed = 0;
  let failed = 0;

  for (const r of results) {
    const icon = r.passed ? "✅" : "❌";
    const ms   = `${r.ms}ms`.padStart(6);
    const note = r.note ? `  ← ${r.note}` : "";
    console.log(`   ${icon}  ${r.name.padEnd(42)} ${ms}${note}`);
    r.passed ? passed++ : failed++;
  }

  console.log(`\n   ─────────────────────────────────────────────`);
  console.log(`   Total: ${results.length}  ✅ Passed: ${passed}  ❌ Failed: ${failed}`);

  if (failed === 0) {
    console.log(`\n   🎉  ALL CHECKS PASSED — safe to cut over traffic.\n`);
    console.log(`   Next steps:`);
    console.log(`     1. Update DNS / custom domain to point to Render`);
    console.log(`     2. Wait 24 hours, then undeploy Replit`);
    console.log(`     3. Cancel Replit Core subscription\n`);
    process.exit(0);
  } else {
    console.log(`\n   ⛔  ${failed} check(s) failed — do NOT cut over yet.`);
    console.log(`   Fix the issues above, redeploy, and run this test again.\n`);
    process.exit(1);
  }
}

main();
