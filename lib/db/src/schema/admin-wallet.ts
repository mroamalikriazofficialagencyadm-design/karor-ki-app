/**
 * Admin Wallet schema — financial management for the platform owner.
 *
 * All payout method details are stored AES-256-GCM encrypted (encrypted_details column).
 * OTPs are short-lived (5 min), single-use codes for MFA on sensitive actions.
 * Activity log records every login attempt + admin action for audit trail.
 */
import {
  pgTable, pgEnum, serial, text, integer, timestamp, boolean, numeric,
} from "drizzle-orm/pg-core";

// ── Enums ─────────────────────────────────────────────────────────────────────

export const withdrawalStatusEnum = pgEnum("withdrawal_status", [
  "pending", "processing", "completed", "failed", "cancelled",
]);

export const payoutMethodTypeEnum = pgEnum("payout_method_type", [
  "crypto_usdt_trc20", "crypto_usdt_erc20", "crypto_btc", "crypto_eth",
  "crypto_bnb", "bank_transfer", "other",
]);

export const adminTxnTypeEnum = pgEnum("admin_txn_type", [
  "subscription", "gift", "manual_credit", "refund", "withdrawal",
]);

export const adminActivityTypeEnum = pgEnum("admin_activity_type", [
  "login_attempt", "login_success", "login_failed",
  "otp_requested", "otp_verified", "otp_failed",
  "withdrawal_initiated", "withdrawal_confirmed", "withdrawal_cancelled",
  "payout_method_added", "payout_method_removed",
  "setting_changed",
]);

// ── Tables ────────────────────────────────────────────────────────────────────

/** Singleton wallet record (there is only ever one row, id = 1). */
export const adminWallet = pgTable("admin_wallet", {
  id:                   serial("id").primaryKey(),
  totalEarningsUsd:     numeric("total_earnings_usd",     { precision: 14, scale: 2 }).notNull().default("0"),
  availableBalanceUsd:  numeric("available_balance_usd",  { precision: 14, scale: 2 }).notNull().default("0"),
  pendingWithdrawalUsd: numeric("pending_withdrawal_usd", { precision: 14, scale: 2 }).notNull().default("0"),
  totalWithdrawnUsd:    numeric("total_withdrawn_usd",    { precision: 14, scale: 2 }).notNull().default("0"),
  updatedAt:            timestamp("updated_at").notNull().defaultNow(),
});

/** Every revenue event credited to the admin wallet. */
export const adminTransactions = pgTable("admin_transactions", {
  id:          serial("id").primaryKey(),
  type:        adminTxnTypeEnum("type").notNull(),
  amountUsd:   numeric("amount_usd", { precision: 14, scale: 2 }).notNull(),
  description: text("description").notNull(),
  reference:   text("reference"),
  userId:      text("user_id"),
  createdAt:   timestamp("created_at").notNull().defaultNow(),
});

/** Payout destinations — bank accounts, crypto wallets, etc. Details are encrypted. */
export const adminPayoutMethods = pgTable("admin_payout_methods", {
  id:               serial("id").primaryKey(),
  type:             payoutMethodTypeEnum("type").notNull(),
  label:            text("label").notNull(),
  encryptedDetails: text("encrypted_details").notNull(), // AES-256-GCM encrypted JSON
  isDefault:        boolean("is_default").notNull().default(false),
  createdAt:        timestamp("created_at").notNull().defaultNow(),
  updatedAt:        timestamp("updated_at").notNull().defaultNow(),
});

/** Withdrawal requests triggered by the admin. */
export const adminWithdrawals = pgTable("admin_withdrawals", {
  id:               serial("id").primaryKey(),
  amountUsd:        numeric("amount_usd", { precision: 14, scale: 2 }).notNull(),
  payoutMethodId:   integer("payout_method_id").notNull(),
  status:           withdrawalStatusEnum("status").notNull().default("pending"),
  notes:            text("notes"),
  ipAddress:        text("ip_address"),
  recaptchaScore:   text("recaptcha_score"),
  otpVerified:      boolean("otp_verified").notNull().default(false),
  createdAt:        timestamp("created_at").notNull().defaultNow(),
  completedAt:      timestamp("completed_at"),
});

/** Short-lived single-use OTP codes for MFA. Expire after 5 minutes. */
export const adminOtpTokens = pgTable("admin_otp_tokens", {
  id:        serial("id").primaryKey(),
  code:      text("code").notNull(),
  purpose:   text("purpose").notNull(), // "withdrawal" | "payout_change" | "login"
  ipAddress: text("ip_address"),
  used:      boolean("used").notNull().default(false),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

/** Immutable audit log — every sensitive admin action is recorded here. */
export const adminActivityLog = pgTable("admin_activity_log", {
  id:          serial("id").primaryKey(),
  type:        adminActivityTypeEnum("type").notNull(),
  description: text("description").notNull(),
  ipAddress:   text("ip_address"),
  userAgent:   text("user_agent"),
  metadata:    text("metadata"), // JSON string
  success:     boolean("success").notNull().default(true),
  createdAt:   timestamp("created_at").notNull().defaultNow(),
});

// ── TypeScript types ──────────────────────────────────────────────────────────

export type AdminWallet        = typeof adminWallet.$inferSelect;
export type AdminTransaction   = typeof adminTransactions.$inferSelect;
export type AdminPayoutMethod  = typeof adminPayoutMethods.$inferSelect;
export type AdminWithdrawal    = typeof adminWithdrawals.$inferSelect;
export type AdminOtpToken      = typeof adminOtpTokens.$inferSelect;
export type AdminActivityEntry = typeof adminActivityLog.$inferSelect;
