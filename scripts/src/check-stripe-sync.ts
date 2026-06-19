/**
 * check-stripe-sync — Diagnostic script
 *
 * Verifies that Stripe payment events have correctly updated VIP status
 * in the local database. Run with:
 *   pnpm --filter @workspace/scripts run check-stripe-sync
 *
 * Requires: DATABASE_URL in environment (same as the API server).
 */
import pg from "pg";

const { Pool } = pg;

const DATABASE_URL = process.env["DATABASE_URL"];
if (!DATABASE_URL) {
  console.error("❌  DATABASE_URL environment variable is not set.");
  process.exit(1);
}

const pool = new Pool({ connectionString: DATABASE_URL });

// ── ANSI colours ──────────────────────────────────────────────────────────────
const green  = (s: string) => `\x1b[32m${s}\x1b[0m`;
const red    = (s: string) => `\x1b[31m${s}\x1b[0m`;
const yellow = (s: string) => `\x1b[33m${s}\x1b[0m`;
const cyan   = (s: string) => `\x1b[36m${s}\x1b[0m`;
const bold   = (s: string) => `\x1b[1m${s}\x1b[0m`;

function fmt(val: string | number | null | undefined, digits = 2): string {
  if (val == null) return "—";
  const n = Number(val);
  return isNaN(n) ? String(val) : `$${n.toFixed(digits)}`;
}

function relDate(dateStr: string | Date | null | undefined): string {
  if (!dateStr) return "—";
  const d    = new Date(dateStr as string);
  const diff = Date.now() - d.getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1)   return "just now";
  if (mins < 60)  return `${mins}m ago`;
  if (mins < 1440) return `${Math.floor(mins / 60)}h ago`;
  return `${Math.floor(mins / 1440)}d ago`;
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  console.log("\n" + bold("╔══════════════════════════════════════════════════╗"));
  console.log(bold("║   Karor Ki App — Stripe ↔ DB Sync Diagnostic     ║"));
  console.log(bold("╚══════════════════════════════════════════════════╝") + "\n");

  // ── 1. Admin Wallet summary ───────────────────────────────────────────────
  console.log(cyan("── 1. Admin Wallet ──────────────────────────────────"));
  try {
    const { rows } = await pool.query("SELECT * FROM admin_wallet LIMIT 1");
    const w = rows[0];
    if (!w) {
      console.log(yellow("  ⚠  admin_wallet row not found — no payments received yet."));
    } else {
      console.log(`  Total earnings:     ${green(fmt(w.total_earnings_usd))}`);
      console.log(`  Available balance:  ${green(fmt(w.available_balance_usd))}`);
      console.log(`  Pending withdrawal: ${yellow(fmt(w.pending_withdrawal_usd))}`);
      console.log(`  Total withdrawn:    ${fmt(w.total_withdrawn_usd)}`);
      console.log(`  Last updated:       ${relDate(w.updated_at)}`);
    }
  } catch (e: unknown) {
    console.log(red(`  ✗ Could not read admin_wallet: ${String(e)}`));
  }

  // ── 2. admin_transactions (Stripe payments logged) ────────────────────────
  console.log("\n" + cyan("── 2. Recent Stripe Transactions (DB log) ───────────"));
  try {
    const { rows } = await pool.query(
      `SELECT id, type, amount_usd, description, reference, created_at
       FROM admin_transactions
       WHERE type = 'subscription'
       ORDER BY created_at DESC
       LIMIT 10`
    );
    if (rows.length === 0) {
      console.log(yellow("  ⚠  No subscription transactions in admin_transactions yet."));
      console.log("     This means either no payments have been completed, or the");
      console.log("     Stripe webhook has not been configured / triggered.");
    } else {
      console.log(`  Found ${bold(String(rows.length))} transaction(s):\n`);
      for (const t of rows) {
        const synced = green("✓ LOGGED");
        console.log(`  ${synced}  ${fmt(t.amount_usd)}  │  ${t.description?.slice(0, 55)}  │  ${relDate(t.created_at)}`);
        if (t.reference) {
          console.log(`           ref: ${t.reference}`);
        }
      }
    }
  } catch (e: unknown) {
    console.log(red(`  ✗ Could not read admin_transactions: ${String(e)}`));
  }

  // ── 3. user_subscriptions (VIP status) ───────────────────────────────────
  console.log("\n" + cyan("── 3. Active VIP Subscriptions ──────────────────────"));
  try {
    const { rows } = await pool.query(
      `SELECT user_id, plan_id, status, expires_at, stripe_subscription_id,
              auto_renewal_enabled, cancel_at_period_end, started_at
       FROM user_subscriptions
       ORDER BY started_at DESC
       LIMIT 10`
    );
    if (rows.length === 0) {
      console.log(yellow("  ⚠  No rows in user_subscriptions."));
      console.log("     Payments may not have been processed yet, or the webhook");
      console.log("     was not received (see point 5 below).");
    } else {
      for (const s of rows) {
        const isActive  = s.status === "active" && new Date(s.expires_at) > new Date();
        const statusStr = isActive ? green("ACTIVE VIP") : red("EXPIRED/INACTIVE");
        console.log(`\n  ${statusStr}`);
        console.log(`    User ID:    ${s.user_id}`);
        console.log(`    Plan:       ${s.plan_id}  |  Expires: ${s.expires_at ? new Date(s.expires_at).toLocaleString() : "—"}`);
        console.log(`    Stripe sub: ${s.stripe_subscription_id ?? yellow("not set (webhook pending?)")}`);
        console.log(`    Auto-renew: ${s.auto_renewal_enabled ? green("yes") : red("no")}  |  Cancel-at-end: ${s.cancel_at_period_end ? yellow("yes") : "no"}`);
      }
    }
  } catch (e: unknown) {
    console.log(red(`  ✗ Could not read user_subscriptions: ${String(e)}`));
  }

  // ── 4. renewal_notifications (upcoming renewal alerts) ───────────────────
  console.log("\n" + cyan("── 4. Renewal Notifications ─────────────────────────"));
  try {
    const { rows } = await pool.query(
      `SELECT user_id, type, message, read, created_at
       FROM renewal_notifications
       ORDER BY created_at DESC
       LIMIT 5`
    );
    if (rows.length === 0) {
      console.log("  No renewal notifications yet (expected until first renewal cycle).");
    } else {
      for (const n of rows) {
        const readStr = n.read ? "read" : yellow("unread");
        console.log(`  [${readStr}] ${n.user_id?.slice(0, 8)}…  ${n.message?.slice(0, 70)}  (${relDate(n.created_at)})`);
      }
    }
  } catch (e: unknown) {
    console.log(red(`  ✗ Could not read renewal_notifications: ${String(e)}`));
  }

  // ── 5. Sync verdict ───────────────────────────────────────────────────────
  console.log("\n" + cyan("── 5. Sync Verdict ──────────────────────────────────"));

  let txnCount  = 0;
  let subCount  = 0;
  try { ({ rows: [{ count: txnCount }] } = await pool.query("SELECT COUNT(*) AS count FROM admin_transactions WHERE type='subscription'")); } catch { /* */ }
  try { ({ rows: [{ count: subCount }] } = await pool.query("SELECT COUNT(*) AS count FROM user_subscriptions WHERE status='active'")); } catch { /* */ }

  const hasTxns = Number(txnCount) > 0;
  const hasSubs = Number(subCount) > 0;

  if (hasTxns && hasSubs) {
    console.log(green("  ✓ SYNCED — Payments are landing in the DB and VIP is being granted."));
  } else if (hasTxns && !hasSubs) {
    console.log(yellow("  ⚠ PARTIAL — Transactions logged but no active VIP rows."));
    console.log("    The checkout.session.completed webhook may not have fired.");
    console.log("    → Set your webhook URL in Stripe Dashboard → Developers → Webhooks:");
    console.log("      https://<your-domain>/api/stripe/webhook");
  } else if (!hasTxns && hasSubs) {
    console.log(yellow("  ⚠ PARTIAL — VIP exists but no wallet transactions. Possible manual grant."));
  } else {
    console.log(yellow("  ⚠ NO DATA — No payments or VIP records yet."));
    console.log("    Complete a test payment with card 4242 4242 4242 4242 on the /vip page.");
    console.log("    Then re-run this script to confirm sync.");
  }

  console.log("\n" + cyan("── 6. Where to Look After a Test Payment ────────────"));
  console.log("  1. Admin Wallet   → /admin/wallet  (Transactions tab) — every $10/$27/$105 payment");
  console.log("  2. Admin Dashboard→ /admin          (Stripe Transactions panel) — live Stripe charges");
  console.log("  3. Users panel    → /admin/users    (find user, check VIP badge)");
  console.log("  4. Stripe Dashboard → Dashboard → Payments (cs_test_… session ID)");
  console.log("  5. API server logs → grep 'Subscription granted' in the workflow console");
  console.log("");

  await pool.end();
}

main().catch(err => {
  console.error(red("\n✗ Fatal error: " + String(err)));
  process.exit(1);
});
