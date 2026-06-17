/**
 * ReportVideoModal — DMCA / copyright takedown + inappropriate content reporting.
 *
 * Posts to POST /api/catalog/dmca. Auto-flags content after 3 reports (server-side).
 * Meets Google Play Store + AdMob policy requirements for user-generated complaints.
 */
import { useState } from "react";
import { Flag, X, AlertTriangle, CheckCircle2, Shield } from "lucide-react";
import { cn } from "@/lib/utils";

interface ReportVideoModalProps {
  videoId?:    number;
  videoTitle?: string;
  videoUrl?:   string;
  onClose:     () => void;
}

const REASONS = [
  {
    value: "copyright",
    label: "Copyright / DMCA",
    emoji: "©",
    desc:  "This content uses my copyrighted material without permission.",
  },
  {
    value: "inappropriate",
    label: "Inappropriate Content",
    emoji: "⚠️",
    desc:  "This content violates community guidelines or contains harmful material.",
  },
  {
    value: "other",
    label: "Other Issue",
    emoji: "💬",
    desc:  "Spam, misleading metadata, or another policy violation.",
  },
] as const;

type Reason = typeof REASONS[number]["value"];

export function ReportVideoModal({ videoId, videoTitle, videoUrl, onClose }: ReportVideoModalProps) {
  const [reason,      setReason]      = useState<Reason | "">("");
  const [email,       setEmail]       = useState("");
  const [description, setDescription] = useState("");
  const [status,      setStatus]      = useState<"idle" | "loading" | "success" | "error">("idle");
  const [errorMsg,    setErrorMsg]    = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!reason || !email) return;

    setStatus("loading");
    setErrorMsg("");

    try {
      const res = await fetch("/api/catalog/dmca", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mediaId:       videoId,
          mediaTitle:    videoTitle,
          mediaUrl:      videoUrl,
          reporterEmail: email.trim(),
          reason,
          description:   description.trim() || undefined,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error ?? "Failed to submit report");
      }

      setStatus("success");
    } catch (err) {
      setStatus("error");
      setErrorMsg(err instanceof Error ? err.message : "An unexpected error occurred");
    }
  }

  return (
    <div className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Sheet */}
      <div className="relative w-full sm:max-w-md bg-[#121220] border border-white/10 rounded-t-3xl sm:rounded-2xl p-6 z-10 shadow-2xl">

        {/* Header */}
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-red-500/15 flex items-center justify-center">
              <Flag className="w-4 h-4 text-red-400" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white leading-none">Report Content</h2>
              <p className="text-white/40 text-xs mt-0.5">Help keep the platform safe</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/8 flex items-center justify-center hover:bg-white/15 transition-colors"
          >
            <X className="w-4 h-4 text-white/60" />
          </button>
        </div>

        {/* ── Success state ─────────────────────────────────────────────── */}
        {status === "success" ? (
          <div className="flex flex-col items-center py-8 gap-4">
            <div className="w-16 h-16 rounded-full bg-green-500/15 flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8 text-green-400" />
            </div>
            <div className="text-center">
              <p className="text-white font-semibold text-lg">Report Submitted</p>
              <p className="text-white/50 text-sm mt-1.5 leading-relaxed">
                Our moderation team will review this within 24 hours.
                Thank you for keeping Karor Ki App safe.
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-white/30 text-xs mt-2">
              <Shield className="w-3 h-3" />
              Content flagged with 3+ reports is removed automatically
            </div>
            <button
              onClick={onClose}
              className="mt-1 px-8 py-2.5 bg-white/10 text-white rounded-xl hover:bg-white/20 transition-colors text-sm font-medium"
            >
              Close
            </button>
          </div>
        ) : (
          /* ── Form ──────────────────────────────────────────────────────── */
          <form onSubmit={handleSubmit} className="space-y-4">

            {videoTitle && (
              <div className="text-white/50 text-xs bg-white/5 border border-white/8 px-3 py-2 rounded-lg line-clamp-1">
                Reporting: <span className="text-white/80 font-medium">{videoTitle}</span>
              </div>
            )}

            {/* Reason selector */}
            <div className="space-y-2">
              <label className="text-white/50 text-[11px] font-semibold uppercase tracking-wider">
                Reason <span className="text-red-400">*</span>
              </label>
              <div className="space-y-2">
                {REASONS.map(r => (
                  <button
                    key={r.value}
                    type="button"
                    onClick={() => setReason(r.value)}
                    className={cn(
                      "w-full flex items-start gap-3 p-3 rounded-xl border text-left transition-all",
                      reason === r.value
                        ? "border-red-500/50 bg-red-500/8"
                        : "border-white/8 bg-white/3 hover:bg-white/6 hover:border-white/15",
                    )}
                  >
                    <span className="text-base leading-none mt-0.5 select-none">{r.emoji}</span>
                    <div className="flex-1 min-w-0">
                      <p className={cn(
                        "text-sm font-semibold",
                        reason === r.value ? "text-red-300" : "text-white",
                      )}>
                        {r.label}
                      </p>
                      <p className="text-white/35 text-xs mt-0.5 leading-snug">{r.desc}</p>
                    </div>
                    {reason === r.value && (
                      <div className="flex-shrink-0 mt-1 w-4 h-4 rounded-full bg-red-500 flex items-center justify-center">
                        <div className="w-1.5 h-1.5 rounded-full bg-white" />
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* Email */}
            <div className="space-y-1.5">
              <label className="text-white/50 text-[11px] font-semibold uppercase tracking-wider">
                Your Email <span className="text-red-400">*</span>
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm placeholder:text-white/25 focus:outline-none focus:border-red-500/50 transition-colors"
              />
            </div>

            {/* Details */}
            <div className="space-y-1.5">
              <label className="text-white/50 text-[11px] font-semibold uppercase tracking-wider">
                Additional Details <span className="text-white/25">(optional)</span>
              </label>
              <textarea
                value={description}
                onChange={e => setDescription(e.target.value)}
                placeholder="Provide any additional context to help our team…"
                rows={3}
                maxLength={2000}
                className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm placeholder:text-white/25 focus:outline-none focus:border-white/25 transition-colors resize-none"
              />
              <p className="text-white/20 text-xs text-right">{description.length}/2000</p>
            </div>

            {/* Error */}
            {status === "error" && errorMsg && (
              <div className="flex items-center gap-2 text-red-400 text-sm bg-red-500/8 border border-red-500/20 rounded-xl px-3 py-2.5">
                <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Submit */}
            <button
              type="submit"
              disabled={!reason || !email || status === "loading"}
              className="w-full py-3 bg-red-500 hover:bg-red-600 active:bg-red-700 disabled:opacity-35 disabled:cursor-not-allowed text-white font-semibold rounded-xl transition-colors text-sm"
            >
              {status === "loading" ? "Submitting…" : "Submit Report"}
            </button>

            <p className="text-white/20 text-[11px] text-center leading-snug">
              Reports are reviewed within 24 h · Content flagged by 3+ users is auto-removed ·
              False reports may result in account suspension
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
