/**
 * Upload — UGC video upload page.
 * Drag-drop or file-picker, real-time AI moderation scan on every keystroke in the title.
 */
import { useState, useCallback, useRef } from "react";
import { Link, useLocation } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import {
  Upload, Film, Tag, Globe, CheckCircle,
  ArrowLeft, Plus, X, AlertTriangle,
} from "lucide-react";
import { Shell } from "@/components/layout/Shell";
import { ModerationBadge, type ModerationStatus } from "@/components/ugc/ModerationBadge";
import { PatrolRobot } from "@/components/ugc/PatrolRobot";
import { cn } from "@/lib/utils";
import { VIPGate } from "@/components/VIPGate";

const ACCEPTED = ["video/mp4","video/webm","video/ogg","video/quicktime","video/x-msvideo"];

interface ModerationResult {
  approved: boolean;
  score: number;
  flags: string[];
  note: string;
  action: string;
  autoBanned: boolean;
  primaryViolation?: string;
}

function UploadContent() {
  const [, navigate] = useLocation();

  // File
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Metadata
  const [title, setTitle]       = useState("");
  const [description, setDesc]  = useState("");
  const [tags, setTags]         = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [regionCode, setRegion] = useState("US");

  // Moderation
  const [modStatus, setModStatus]   = useState<ModerationStatus>("idle");
  const [modResult, setModResult]   = useState<ModerationResult | null>(null);
  const modDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Submit
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted]   = useState(false);
  const [fileError, setFileError]   = useState<string | null>(null);

  // ── File drop / pick ────────────────────────────────────────────────────
  const handleFile = (f: File) => {
    setFileError(null);
    if (!ACCEPTED.includes(f.type)) {
      setFileError("Only video files are supported: mp4, webm, mov, avi.");
      return;
    }
    if (f.size > 500 * 1024 * 1024) {
      setFileError("File too large — maximum 500 MB allowed.");
      return;
    }
    setFile(f);
  };

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) handleFile(f);
  }, []);

  // ── Live moderation scan (debounced 800ms) ──────────────────────────────
  const scanContent = useCallback(async (t: string) => {
    if (!t.trim()) { setModStatus("idle"); setModResult(null); return; }
    setModStatus("scanning");
    if (modDebounce.current) clearTimeout(modDebounce.current);
    modDebounce.current = setTimeout(async () => {
      try {
        const res = await fetch("/api/ugc/upload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: "preview_user",
            title: t,
            description,
            tags,
            regionCode,
            dryRun: true,   // server logs but doesn't persist
          }),
        });
        if (res.ok) {
          const data = await res.json();
          const r: ModerationResult = data.moderation;
          setModResult(r);
          if (r.action === "ban")     setModStatus("banned");
          else if (r.action === "reject") setModStatus("rejected");
          else if (r.action === "flag")   setModStatus("flagged");
          else                            setModStatus("approved");
        }
      } catch {
        setModStatus("idle");
      }
    }, 800);
  }, [description, tags, regionCode]);

  const handleTitleChange = (v: string) => {
    setTitle(v);
    scanContent(v);
  };

  // ── Tags ────────────────────────────────────────────────────────────────
  const addTag = () => {
    const t = tagInput.trim().toLowerCase().replace(/^#/, "");
    if (t && !tags.includes(t) && tags.length < 10) {
      setTags([...tags, t]);
      setTagInput("");
    }
  };

  // ── Submit ──────────────────────────────────────────────────────────────
  const canSubmit = title.trim().length >= 3 && file && (modStatus === "approved" || modStatus === "flagged");

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/ugc/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: "demo_user",
          title,
          description,
          tags,
          regionCode,
          mimeType: file!.type,
          fileSizeBytes: file!.size,
          durationSeconds: null,
        }),
      });
      if (res.ok) {
        setSubmitted(true);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <Shell>
        <div className="min-h-[60vh] flex flex-col items-center justify-center gap-6 text-center px-4">
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            className="w-24 h-24 rounded-full bg-emerald-950/60 border border-emerald-500/40 flex items-center justify-center"
          >
            <CheckCircle className="w-12 h-12 text-emerald-400" />
          </motion.div>
          <div>
            <h2 className="text-2xl font-bold text-white mb-2">Upload Submitted!</h2>
            <p className="text-white/50 max-w-sm">
              Your video passed the AI safety scan and is being processed. It will be visible in your Studio shortly.
            </p>
          </div>
          <div className="flex gap-3">
            <Link href="/studio" className="px-6 py-2.5 rounded-full bg-primary text-black font-bold text-sm hover:bg-primary/90 transition-colors">
              Go to Studio
            </Link>
            <button onClick={() => { setSubmitted(false); setFile(null); setTitle(""); setDesc(""); setTags([]); }}
              className="px-6 py-2.5 rounded-full bg-white/10 border border-white/10 text-white font-semibold text-sm hover:bg-white/15 transition-colors">
              Upload Another
            </button>
          </div>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <div className="container mx-auto px-4 py-8 max-w-5xl">
        {/* Header */}
        <div className="flex items-center gap-4 mb-8">
          <Link href="/studio" className="p-2 rounded-full bg-white/5 border border-white/10 text-white/60 hover:text-white transition-colors">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-white">Upload Video</h1>
            <p className="text-sm text-white/40">All content is scanned by our AI moderation system before publishing</p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left: upload + form */}
          <div className="lg:col-span-2 space-y-5">

            {/* File type / size error banner */}
            {fileError && (
              <div className="flex items-start gap-3 p-3 rounded-xl bg-red-950/50 border border-red-500/25 text-red-300 text-sm">
                <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-400" />
                <span>{fileError}</span>
              </div>
            )}

            {/* Drop zone */}
            <div
              className={cn(
                "relative border-2 border-dashed rounded-2xl transition-all duration-300 cursor-pointer",
                file
                  ? "border-primary/60 bg-primary/5"
                  : dragging
                    ? "border-primary bg-primary/10 scale-[1.01]"
                    : "border-white/15 bg-zinc-900/50 hover:border-white/30 hover:bg-zinc-900",
              )}
              onDragEnter={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={onDrop}
              onClick={() => !file && fileRef.current?.click()}
            >
              <input
                ref={fileRef}
                type="file"
                accept={ACCEPTED.join(",")}
                className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
              />
              <div className="p-10 flex flex-col items-center gap-3 text-center">
                {file ? (
                  <>
                    <Film className="w-10 h-10 text-primary" />
                    <div>
                      <p className="font-semibold text-white">{file.name}</p>
                      <p className="text-sm text-white/40">{(file.size / 1024 / 1024).toFixed(1)} MB · {file.type}</p>
                    </div>
                    <button
                      onClick={(e) => { e.stopPropagation(); setFile(null); }}
                      className="flex items-center gap-1.5 text-xs text-red-400 hover:text-red-300 transition-colors mt-1"
                    >
                      <X className="w-3.5 h-3.5" /> Remove
                    </button>
                  </>
                ) : (
                  <>
                    <Upload className="w-10 h-10 text-white/30" />
                    <p className="text-white/60 font-medium">Drag & drop your video here</p>
                    <p className="text-xs text-white/30">MP4, WebM, MOV, AVI · Max 500 MB · Max 10 minutes</p>
                    <div className="px-4 py-2 rounded-full bg-white/10 border border-white/10 text-sm font-semibold text-white/70 mt-2">
                      Browse Files
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Title */}
            <div className="space-y-2">
              <label className="text-sm font-semibold text-white/70">Title *</label>
              <input
                type="text"
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                placeholder="Add a title that describes your video…"
                maxLength={150}
                className="w-full px-4 py-3 rounded-xl bg-zinc-900/80 border border-white/10 text-white placeholder:text-white/30 focus:outline-none focus:border-primary/50 transition-colors"
              />
              <div className="flex justify-between">
                <span className="text-xs text-white/30">AI scans as you type</span>
                <span className="text-xs text-white/30">{title.length}/150</span>
              </div>
            </div>

            {/* Live moderation badge */}
            <AnimatePresence>
              {modStatus !== "idle" && (
                <motion.div
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                >
                  <ModerationBadge
                    status={modStatus}
                    score={modResult?.score}
                    note={modResult?.note}
                    flags={modResult?.flags}
                  />
                </motion.div>
              )}
            </AnimatePresence>

            {/* Description */}
            <div className="space-y-2">
              <label className="text-sm font-semibold text-white/70">Description</label>
              <textarea
                value={description}
                onChange={(e) => setDesc(e.target.value)}
                placeholder="Tell viewers what your video is about…"
                rows={3}
                maxLength={2000}
                className="w-full px-4 py-3 rounded-xl bg-zinc-900/80 border border-white/10 text-white placeholder:text-white/30 focus:outline-none focus:border-primary/50 transition-colors resize-none"
              />
            </div>

            {/* Tags */}
            <div className="space-y-2">
              <label className="flex items-center gap-1.5 text-sm font-semibold text-white/70">
                <Tag className="w-4 h-4" /> Tags
              </label>
              <div className="flex flex-wrap gap-2 p-3 rounded-xl bg-zinc-900/80 border border-white/10 min-h-[48px]">
                {tags.map((t) => (
                  <span key={t} className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary/15 border border-primary/30 text-xs font-semibold text-primary">
                    #{t}
                    <button onClick={() => setTags(tags.filter((x) => x !== t))} className="hover:text-red-400 transition-colors">
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
                {tags.length < 10 && (
                  <input
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTag(); } }}
                    placeholder={tags.length === 0 ? "Add tags (press Enter)…" : "+"}
                    className="flex-1 min-w-[120px] bg-transparent text-sm text-white placeholder:text-white/30 outline-none"
                  />
                )}
              </div>
            </div>

            {/* Region */}
            <div className="space-y-2">
              <label className="flex items-center gap-1.5 text-sm font-semibold text-white/70">
                <Globe className="w-4 h-4" /> Region
              </label>
              <select
                value={regionCode}
                onChange={(e) => setRegion(e.target.value)}
                className="w-full px-4 py-3 rounded-xl bg-zinc-900/80 border border-white/10 text-white focus:outline-none focus:border-primary/50 transition-colors"
              >
                {[["US","United States"],["PK","Pakistan"],["IN","India"],["GB","United Kingdom"],
                  ["SA","Saudi Arabia"],["AE","UAE"],["EG","Egypt"],["TR","Turkey"],
                  ["ID","Indonesia"],["NG","Nigeria"],["BD","Bangladesh"]
                ].map(([code, name]) => (
                  <option key={code} value={code}>{name}</option>
                ))}
              </select>
            </div>

            {/* Submit */}
            <button
              onClick={handleSubmit}
              disabled={!canSubmit || submitting}
              className={cn(
                "w-full py-4 rounded-2xl font-bold text-base transition-all duration-300",
                canSubmit && !submitting
                  ? "bg-primary text-black hover:bg-primary/90 shadow-[0_0_30px_rgba(255,193,7,0.3)] hover:shadow-[0_0_40px_rgba(255,193,7,0.5)]"
                  : "bg-white/5 border border-white/10 text-white/30 cursor-not-allowed"
              )}
            >
              {submitting ? "Uploading & Scanning…" : "Submit for AI Review"}
            </button>

            {/* Rejection message */}
            {(modStatus === "rejected" || modStatus === "banned") && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-red-950/30 border border-red-500/20">
                <AlertTriangle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                <p className="text-xs text-red-300">
                  Upload blocked. Please review our{" "}
                  <Link href="/studio" className="underline hover:text-white">Community Guidelines</Link>
                  {" "}and revise your content.
                </p>
              </div>
            )}
          </div>

          {/* Right: AI moderation status */}
          <div className="space-y-4">
            <PatrolRobot />

            <div className="p-4 rounded-2xl bg-zinc-900/60 border border-white/5 space-y-3">
              <h3 className="text-sm font-bold text-white">Content Guidelines</h3>
              {[
                ["✅","Original content you created"],
                ["✅","Safe for all audiences (AdMob policy)"],
                ["✅","No copyrighted material"],
                ["❌","Adult or explicit content"],
                ["❌","Violence, terrorism, hate speech"],
                ["❌","Child safety violations"],
                ["❌","Misleading or spam content"],
              ].map(([icon, rule]) => (
                <div key={rule} className="flex items-center gap-2 text-xs text-white/50">
                  <span>{icon}</span>
                  <span>{rule}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </Shell>
  );
}

export default function UploadPage() {
  return (
    <VIPGate module="upload" title="Video Upload">
      <UploadContent />
    </VIPGate>
  );
}
