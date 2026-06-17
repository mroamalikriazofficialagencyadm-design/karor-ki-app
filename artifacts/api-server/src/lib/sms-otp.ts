/**
 * SMS OTP — MSG91 Flow API sender with Alphanumeric Sender ID.
 *
 * OTP messages arrive from your registered sender name (e.g. "KAROR")
 * instead of a random number. Many phones (especially Android) automatically
 * label alphanumeric sender IDs as verified/official in the SMS thread.
 *
 * Required Replit Secrets:
 *   MSG91_AUTH_KEY      — from MSG91 dashboard → API Keys
 *   MSG91_TEMPLATE_ID   — Flow/template ID created in MSG91
 *
 * Optional Replit Secrets:
 *   MSG91_SENDER_ID     — alphanumeric sender (default: "KAROR", max 6 chars for India/Pakistan)
 *
 * One-time MSG91 setup:
 *   1. Sign up at msg91.com → get free trial credits
 *   2. Dashboard → SMS → Templates → Create template
 *      Body example: "##OTP## is your KAROR verification code. Valid for 10 minutes."
 *      (Use ##OTP## as the variable placeholder — MSG91 replaces it with the code)
 *   3. Dashboard → Sender IDs → Apply for alphanumeric sender "KAROR"
 *      (instant in many regions; DLT approval required for India)
 *   4. Copy your Auth Key and Template/Flow ID into Replit Secrets
 *
 * Phone format: MSG91 expects numbers WITHOUT the "+" prefix in E.164.
 *   E.g. "+923001234567" → "923001234567"
 */

const AUTH_KEY   = process.env["MSG91_AUTH_KEY"]    ?? "";
const TEMPLATE   = process.env["MSG91_TEMPLATE_ID"] ?? "";
const SENDER     = process.env["MSG91_SENDER_ID"]   ?? "KAROR";

export function isSmsConfigured(): boolean {
  return Boolean(AUTH_KEY && TEMPLATE);
}

export async function sendSmsOtp(phone: string, code: string): Promise<void> {
  if (!AUTH_KEY || !TEMPLATE) throw new Error("MSG91 not configured — set MSG91_AUTH_KEY and MSG91_TEMPLATE_ID");

  // MSG91 expects E.164 without the leading "+"
  const mobile = phone.startsWith("+") ? phone.slice(1) : phone;

  const body = {
    flow_id: TEMPLATE,
    sender:  SENDER,
    mobiles: mobile,
    OTP:     code,          // matches ##OTP## in the MSG91 template
    otp:     code,          // some templates use lowercase
    "1":     code,          // some templates use positional {{1}}
  };

  const r = await fetch("https://control.msg91.com/api/v5/flow/", {
    method:  "POST",
    headers: {
      "Content-Type": "application/json",
      "authkey":      AUTH_KEY,
    },
    body: JSON.stringify(body),
  });

  const data = await r.json().catch(() => ({})) as { type?: string; message?: string };

  if (!r.ok || data.type === "error") {
    throw new Error(`MSG91 error ${r.status}: ${data.message ?? r.statusText}`);
  }
}
