/**
 * Admin OTP — generates and verifies single-use 6-digit codes for MFA.
 * Each code expires after 5 minutes and is invalidated immediately on use.
 */
import { randomInt } from "crypto";
import { db } from "@workspace/db";
import { adminOtpTokens, adminActivityLog } from "@workspace/db";
import { eq, and, gt, lt } from "drizzle-orm";

const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes

/** Returns a cryptographically random 6-digit string (100000–999999). */
function randomCode(): string {
  return String(randomInt(100_000, 1_000_000));
}

/** Cleans up expired OTP tokens (runs automatically on each generate call). */
async function purgeExpired(): Promise<void> {
  try {
    await db.delete(adminOtpTokens).where(lt(adminOtpTokens.expiresAt, new Date()));
  } catch {
    // Non-fatal — best effort cleanup
  }
}

/**
 * Creates a new OTP for the given purpose.
 * Returns the plaintext code — caller must display it securely to the admin.
 */
export async function createOtp(purpose: string, ipAddress?: string): Promise<string> {
  await purgeExpired();
  const code      = randomCode();
  const expiresAt = new Date(Date.now() + OTP_TTL_MS);

  await db.insert(adminOtpTokens).values({
    code,
    purpose,
    ipAddress: ipAddress ?? null,
    expiresAt,
  });

  // Log the OTP request
  await db.insert(adminActivityLog).values({
    type:        "otp_requested",
    description: `OTP requested for action: ${purpose}`,
    ipAddress:   ipAddress ?? null,
    success:     true,
  }).catch(() => { /* non-fatal */ });

  return code;
}

/**
 * Verifies a submitted OTP code for the given purpose.
 * Returns true if valid; marks the token as used immediately.
 */
export async function verifyOtp(
  code: string,
  purpose: string,
  ipAddress?: string,
): Promise<boolean> {
  const now = new Date();
  const rows = await db
    .select()
    .from(adminOtpTokens)
    .where(and(
      eq(adminOtpTokens.code,    code),
      eq(adminOtpTokens.purpose, purpose),
      eq(adminOtpTokens.used,    false),
      gt(adminOtpTokens.expiresAt, now),
    ))
    .limit(1);

  const token = rows[0];

  if (!token) {
    await db.insert(adminActivityLog).values({
      type:        "otp_failed",
      description: `OTP verification failed for action: ${purpose}`,
      ipAddress:   ipAddress ?? null,
      success:     false,
    }).catch(() => { /* non-fatal */ });
    return false;
  }

  // Immediately invalidate
  await db.update(adminOtpTokens)
    .set({ used: true })
    .where(eq(adminOtpTokens.id, token.id));

  await db.insert(adminActivityLog).values({
    type:        "otp_verified",
    description: `OTP verified for action: ${purpose}`,
    ipAddress:   ipAddress ?? null,
    success:     true,
  }).catch(() => { /* non-fatal */ });

  return true;
}
