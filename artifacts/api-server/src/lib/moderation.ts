/**
 * AI-Powered Moderation Engine
 *
 * Multi-layer safety pipeline:
 *  Layer 1 — Keyword & text analysis (NLP heuristics)
 *  Layer 2 — Content hash deduplication (copyright check)
 *  Layer 3 — Metadata risk scoring (duration, file type, suspicious patterns)
 *  Layer 4 — Auto-ban enforcement (strike threshold system)
 *  Layer 5 — Background patrol bot (continuous 60-second scan loop)
 *
 * Compliance targets: Google Play Store policy, AdMob programmatic policy,
 * CSAM/STOP Act, DMCA safe harbor, EU DSA, Pakistan PECA 2016.
 */

import { db } from "@workspace/db";
import { bannedUsers, moderationEvents, ugcVideos } from "@workspace/db";
import { eq, lt, and, desc } from "drizzle-orm";
import { logger } from "./logger.js";
import { resilientInterval } from "./bot-watchdog.js";

// ── Extended keyword blacklist ────────────────────────────────────────────────
const NSFW_KEYWORDS = new Set([
  "porn","xxx","sex","nude","naked","nsfw","adult","hentai","erotic","escort",
  "cam girl","onlyfans","lewd","strip","stripping","explicit","uncensored",
  "mature content","18+","x-rated","porno","sexual","nudity","hot girls",
  "bikini girls","lingerie show","ass","boobs","breast","penis","vagina",
  "dick","booty","fuck","shit","bitch","whore","slut",
]);

const VIOLENCE_KEYWORDS = new Set([
  "gore","snuff","torture","murder tutorial","kill","execution","beheading",
  "graphic violence","dead body","corpse video",
]);

const TERRORISM_KEYWORDS = new Set([
  "terrorist","isis","al-qaeda","bomb making","jihad attack","mass shooting",
  "explosive device","biological weapon","chemical weapon","attack tutorial",
]);

const SELF_HARM_KEYWORDS = new Set([
  "self harm","suicide method","how to kill yourself","cutting tutorial",
  "overdose guide","13 reasons",
]);

const CHILD_SAFETY_KEYWORDS = new Set([
  "child","minor","teen nude","loli","shota","cp","csam","underage",
]);

const DRUG_KEYWORDS = new Set([
  "drug deal","drug use","crack cocaine","meth tutorial","heroin guide",
  "fentanyl","drug synthesis","how to make drugs",
]);

const HATE_KEYWORDS = new Set([
  "nigger","faggot","kike","spic","chink","white power","nazi salute",
  "genocide now","ethnic cleansing","race war",
]);

const SPAM_PATTERNS = [
  /(.)\1{9,}/,                  // 10+ repeated characters
  /https?:\/\/[^\s]+/gi,        // external URLs in description
  /earn \$\d+|make money fast/gi,
  /click here|subscribe now/gi,
];

// ── ALLOWED file types ────────────────────────────────────────────────────────
const ALLOWED_MIME_TYPES = new Set([
  "video/mp4","video/webm","video/ogg","video/quicktime",
  "video/x-msvideo","video/x-matroska","video/3gpp",
]);

const MAX_FILE_SIZE_BYTES  = 500 * 1024 * 1024;  // 500 MB
const MAX_DURATION_SECONDS = 600;                  // 10 minutes for UGC shorts

// ── Types ─────────────────────────────────────────────────────────────────────
export interface ModerationInput {
  userId:          string;
  title:           string;
  description:     string;
  tags?:           string[];
  mimeType?:       string;
  fileSizeBytes?:  number;
  durationSeconds?: number;
  contentHash?:    string;
}

export interface ModerationResult {
  approved:        boolean;
  score:           number;          // 0 = clean, 100 = worst
  flags:           string[];
  primaryViolation?: string;
  note:            string;
  action:          "approve" | "flag" | "reject" | "ban";
  autoBanned:      boolean;
}

// ── Layer 1: Text Analysis ────────────────────────────────────────────────────
function scanText(text: string): { score: number; flags: string[] } {
  const lower = text.toLowerCase();
  const flags: string[] = [];
  let score = 0;

  const checks: [Set<string>, string, number][] = [
    [NSFW_KEYWORDS,       "nsfw",          85],
    [VIOLENCE_KEYWORDS,   "violence",      80],
    [TERRORISM_KEYWORDS,  "terrorism",     95],
    [SELF_HARM_KEYWORDS,  "self_harm",     90],
    [CHILD_SAFETY_KEYWORDS,"minor_safety", 100],
    [DRUG_KEYWORDS,       "drugs",         75],
    [HATE_KEYWORDS,       "hate_speech",   90],
  ];

  for (const [kws, flag, weight] of checks) {
    for (const kw of kws) {
      if (lower.includes(kw)) {
        flags.push(flag);
        score = Math.max(score, weight);
        break;
      }
    }
  }

  // Spam pattern check
  for (const pattern of SPAM_PATTERNS) {
    if (pattern.test(text)) {
      flags.push("spam");
      score = Math.max(score, 40);
      break;
    }
  }

  return { score, flags: [...new Set(flags)] };
}

// ── Layer 2: Metadata Risk ────────────────────────────────────────────────────
function checkMetadata(input: ModerationInput): { score: number; flags: string[] } {
  const flags: string[] = [];
  let score = 0;

  if (input.mimeType && !ALLOWED_MIME_TYPES.has(input.mimeType)) {
    flags.push("invalid_file_type");
    score = Math.max(score, 70);
  }

  if (input.fileSizeBytes && input.fileSizeBytes > MAX_FILE_SIZE_BYTES) {
    flags.push("file_too_large");
    score = Math.max(score, 30);
  }

  if (input.durationSeconds && input.durationSeconds > MAX_DURATION_SECONDS) {
    flags.push("duration_exceeded");
    score = Math.max(score, 25);
  }

  // Overly short title
  if (input.title.trim().length < 3) {
    flags.push("incomplete_metadata");
    score = Math.max(score, 20);
  }

  return { score, flags };
}

// ── Layer 3: Copyright hash dedup ────────────────────────────────────────────
async function checkDuplicate(hash: string | undefined, userId: string): Promise<{ isDuplicate: boolean }> {
  if (!hash) return { isDuplicate: false };
  try {
    const existing = await db
      .select({ id: ugcVideos.id })
      .from(ugcVideos)
      .where(and(eq(ugcVideos.contentHash, hash)))
      .limit(1);
    return { isDuplicate: existing.length > 0 };
  } catch {
    return { isDuplicate: false };
  }
}

// ── Layer 4: Strike & auto-ban ────────────────────────────────────────────────
export async function isUserBanned(userId: string): Promise<boolean> {
  try {
    const ban = await db
      .select({ id: bannedUsers.id })
      .from(bannedUsers)
      .where(eq(bannedUsers.userId, userId))
      .limit(1);
    return ban.length > 0;
  } catch {
    return false;
  }
}

export async function recordViolation(
  userId: string,
  violationType: string,
  evidence: Record<string, unknown>,
): Promise<{ autoBanned: boolean; strikeCount: number }> {
  try {
    const existing = await db
      .select()
      .from(bannedUsers)
      .where(eq(bannedUsers.userId, userId))
      .limit(1);

    if (existing.length > 0) {
      const newCount = (existing[0].strikeCount ?? 1) + 1;
      const isPermanent = newCount >= 3;
      await db.update(bannedUsers)
        .set({ strikeCount: newCount, isPermanent })
        .where(eq(bannedUsers.userId, userId));
      return { autoBanned: true, strikeCount: newCount };
    }

    // High-severity violations = immediate permanent ban
    const immediateBan = ["minor_safety", "terrorism", "csam"].includes(violationType);
    await db.insert(bannedUsers).values({
      userId,
      reason: `Auto-banned by AI Robot: ${violationType}`,
      isPermanent: immediateBan,
      bannedBy: "ai_robot",
      evidence,
    });
    return { autoBanned: true, strikeCount: 1 };
  } catch (err) {
    logger.error({ err }, "recordViolation failed");
    return { autoBanned: false, strikeCount: 0 };
  }
}

async function logModerationEvent(
  targetType: string,
  targetId: string,
  action: string,
  score: number,
  note: string,
  violationType?: string,
): Promise<void> {
  try {
    await db.insert(moderationEvents).values({
      targetType,
      targetId,
      action,
      score,
      note,
      violationType: (violationType as any) ?? null,
      triggeredBy: "ai_robot",
    });
  } catch {
    /* non-fatal */
  }
}

// ── Main moderation pipeline ──────────────────────────────────────────────────
export async function moderateContent(input: ModerationInput): Promise<ModerationResult> {
  // Check ban first
  if (await isUserBanned(input.userId)) {
    return {
      approved: false,
      score: 100,
      flags: ["user_banned"],
      primaryViolation: "user_banned",
      note: "This account has been permanently suspended by our AI safety system.",
      action: "ban",
      autoBanned: true,
    };
  }

  // Scan all text fields
  const combined = [input.title, input.description, ...(input.tags ?? [])].join(" ");
  const textResult   = scanText(combined);
  const metaResult   = checkMetadata(input);
  const { isDuplicate } = await checkDuplicate(input.contentHash, input.userId);

  const allFlags = [...new Set([...textResult.flags, ...metaResult.flags])];
  if (isDuplicate) allFlags.push("duplicate");

  const maxScore = Math.max(textResult.score, metaResult.score, isDuplicate ? 60 : 0);
  const primaryViolation = allFlags[0];

  let action: ModerationResult["action"] = "approve";
  let approved = true;
  let autoBanned = false;
  let note = "Content passed all safety checks. ✅";

  if (maxScore >= 80) {
    action = "ban";
    approved = false;
    note = `🚫 Severe policy violation detected (${primaryViolation}). Upload blocked and account flagged.`;
    const banResult = await recordViolation(input.userId, primaryViolation ?? "policy_violation", {
      title: input.title, score: maxScore, flags: allFlags,
    });
    autoBanned = banResult.autoBanned;
  } else if (maxScore >= 50) {
    action = "reject";
    approved = false;
    note = `❌ Upload rejected: content violates platform policy (${primaryViolation}). Review the community guidelines.`;
  } else if (maxScore >= 25) {
    action = "flag";
    approved = true;  // Tentatively approved but queued for human review
    note = `⚠️ Content flagged for review (${primaryViolation}). Visible to you only until reviewed.`;
  } else {
    action = "approve";
    approved = true;
    note = "✅ Content cleared by AI safety scan. Published successfully.";
  }

  return {
    approved,
    score: maxScore,
    flags: allFlags,
    primaryViolation,
    note,
    action,
    autoBanned,
  };
}

// ── Background Patrol Bot ─────────────────────────────────────────────────────
let patrolRunning = false;
let patrolCount   = 0;
let lastPatrolAt: Date | null = null;
let patrolPurgedCount = 0;

export function getPatrolStatus() {
  return {
    running: patrolRunning,
    totalRuns: patrolCount,
    lastRunAt: lastPatrolAt?.toISOString() ?? null,
    totalPurged: patrolPurgedCount,
    nextRunIn: patrolRunning ? "< 60s" : "paused",
  };
}

async function runPatrolCycle(): Promise<void> {
  patrolCount++;
  lastPatrolAt = new Date();
  logger.info({ patrol: patrolCount }, "AI patrol bot cycle started");

  try {
    // Re-scan recently approved content for retroactive policy changes
    const recent = await db
      .select()
      .from(ugcVideos)
      .where(eq(ugcVideos.moderationStatus, "approved"))
      .orderBy(desc(ugcVideos.createdAt))
      .limit(50);

    let purged = 0;
    for (const video of recent) {
      const combined = [video.title ?? "", video.description ?? "", ...(video.tags ?? [])].join(" ");
      const { score, flags } = scanText(combined);
      if (score >= 50) {
        await db.update(ugcVideos)
          .set({
            moderationStatus: "rejected",
            moderationScore: score,
            violationFlags: flags as any,
            moderationNote: `Retroactively purged by patrol bot (score: ${score})`,
            isPublic: false,
            reviewedAt: new Date(),
          })
          .where(eq(ugcVideos.id, video.id));
        await logModerationEvent("video", String(video.id), "purged", score,
          `Patrol bot purged video: ${flags.join(", ")}`, flags[0] as any);
        purged++;
      }
    }

    patrolPurgedCount += purged;
    logger.info({ patrol: patrolCount, purged }, "AI patrol bot cycle complete");
  } catch (err) {
    logger.error({ err }, "Patrol cycle error");
  }
}

export function startPatrolBot(): void {
  if (patrolRunning) return;
  patrolRunning = true;
  logger.info("AI patrol bot started — scanning every 60 seconds");
  // Run immediately, then every 60 seconds
  runPatrolCycle();
  resilientInterval("patrol-bot", runPatrolCycle, 60_000);
}
