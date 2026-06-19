/**
 * Admin notification helper — fire-and-forget insert into admin_notifications.
 * Used by auth, stripe webhook, and admin routes.
 */
import { pool } from "@workspace/db";

export async function fireNotification(
  type:  "new_user" | "payment" | "ban" | "system",
  title: string,
  body?: string,
  data?: Record<string, unknown>,
): Promise<void> {
  try {
    await pool.query(
      `INSERT INTO admin_notifications (type, title, body, data)
       VALUES ($1, $2, $3, $4)`,
      [type, title, body ?? null, data ? JSON.stringify(data) : null],
    );
  } catch {
    // Never throw — notifications are best-effort
  }
}
