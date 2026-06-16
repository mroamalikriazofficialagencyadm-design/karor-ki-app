/**
 * ModerationBadge — shows the AI moderation result inline in the upload form.
 * Color-coded: green = approved, yellow = flagged, red = rejected/banned.
 */
import { CheckCircle, AlertTriangle, XCircle, Shield, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export type ModerationStatus = "idle" | "scanning" | "approved" | "flagged" | "rejected" | "banned";

interface ModerationBadgeProps {
  status: ModerationStatus;
  score?: number;
  note?: string;
  flags?: string[];
  className?: string;
}

const STATUS_CONFIG: Record<ModerationStatus, {
  icon: typeof CheckCircle;
  color: string;
  bg: string;
  border: string;
  label: string;
}> = {
  idle:     { icon: Shield,        color: "text-white/40",   bg: "bg-white/5",      border: "border-white/10",    label: "AI Moderation Ready" },
  scanning: { icon: Loader2,       color: "text-blue-400",   bg: "bg-blue-950/50",  border: "border-blue-500/30", label: "AI Robot Scanning…" },
  approved: { icon: CheckCircle,   color: "text-emerald-400",bg: "bg-emerald-950/50",border:"border-emerald-500/30",label: "Passed — Safe to Publish" },
  flagged:  { icon: AlertTriangle, color: "text-yellow-400", bg: "bg-yellow-950/50",border: "border-yellow-500/30",label: "Flagged for Review" },
  rejected: { icon: XCircle,       color: "text-red-400",    bg: "bg-red-950/50",   border: "border-red-500/30",  label: "Rejected — Policy Violation" },
  banned:   { icon: Shield,        color: "text-red-500",    bg: "bg-red-950/80",   border: "border-red-600/50",  label: "Account Suspended" },
};

const FLAG_LABELS: Record<string, string> = {
  nsfw: "Adult Content", violence: "Violence", terrorism: "Terrorism",
  self_harm: "Self-Harm", minor_safety: "Child Safety", drugs: "Drug Content",
  hate_speech: "Hate Speech", spam: "Spam", duplicate: "Duplicate Content",
  invalid_file_type: "Invalid File", file_too_large: "File Too Large",
  duration_exceeded: "Duration Exceeded", user_banned: "Account Banned",
};

export function ModerationBadge({ status, score, note, flags = [], className }: ModerationBadgeProps) {
  const cfg = STATUS_CONFIG[status];
  const Icon = cfg.icon;

  return (
    <div className={cn("rounded-xl border p-4", cfg.bg, cfg.border, className)}>
      <div className="flex items-center gap-3">
        <Icon className={cn("w-5 h-5 flex-shrink-0", cfg.color, status === "scanning" && "animate-spin")} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className={cn("text-sm font-semibold", cfg.color)}>{cfg.label}</span>
            {score !== undefined && status !== "idle" && status !== "scanning" && (
              <span className={cn("text-xs font-mono px-2 py-0.5 rounded-full border", cfg.color, cfg.border, cfg.bg)}>
                Risk: {score}/100
              </span>
            )}
          </div>
          {note && (
            <p className="text-xs text-white/50 mt-1 leading-relaxed">{note}</p>
          )}
        </div>
      </div>

      {flags.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-3">
          {flags.map((f) => (
            <span
              key={f}
              className={cn("text-[10px] font-semibold px-2 py-0.5 rounded-full border uppercase tracking-wider", cfg.color, cfg.border, cfg.bg)}
            >
              {FLAG_LABELS[f] ?? f}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
