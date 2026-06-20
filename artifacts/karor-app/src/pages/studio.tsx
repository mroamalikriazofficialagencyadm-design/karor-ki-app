/**
 * Creator Studio — dashboard for managing uploads, live history, earnings.
 */
import { useState, useEffect, useCallback } from "react";
import { Link } from "wouter";
import { motion } from "framer-motion";
import {
  Upload, Radio, BarChart3, Shield, Play,
  Clock, Eye, ThumbsUp, Coins, CheckCircle,
  AlertTriangle, XCircle, Plus,
} from "lucide-react";
import { Shell } from "@/components/layout/Shell";
import { PatrolRobot }  from "@/components/ugc/PatrolRobot";
import { RewardedAd }  from "@/components/ads/RewardedAd";
import { cn } from "@/lib/utils";
import { VIPGate } from "@/components/VIPGate";

type TabId = "videos" | "live" | "earnings" | "safety";

interface Upload {
  id: number;
  title: string;
  moderationStatus: string;
  moderationScore: number;
  viewCount: number;
  likeCount: number;
  isPublic: boolean;
  createdAt: string;
  durationSeconds: number | null;
}

const STATUS_ICON: Record<string, { icon: typeof CheckCircle; color: string; label: string }> = {
  approved:    { icon: CheckCircle,   color: "text-emerald-400", label: "Approved" },
  flagged:     { icon: AlertTriangle, color: "text-yellow-400",  label: "Under Review" },
  rejected:    { icon: XCircle,       color: "text-red-400",     label: "Rejected" },
  auto_banned: { icon: Shield,        color: "text-red-500",     label: "Banned" },
  pending:     { icon: Clock,         color: "text-blue-400",    label: "Scanning" },
};

function StudioContent() {
  const [activeTab, setTab] = useState<TabId>("videos");
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [loadingUploads, setLoadingUploads] = useState(false);

  // ── Rewarded ad (Coins tab) ────────────────────────────────────────────────
  const [showRewardedAd, setShowRewardedAd] = useState(false);
  const [coinsBalance,   setCoinsBalance]   = useState(0);
  const [rewardedMsg,    setRewardedMsg]     = useState<string | null>(null);

  const handleRewardGranted = useCallback(() => {
    setShowRewardedAd(false);
    setCoinsBalance(prev => prev + 50);
    setRewardedMsg("🎉 +50 Coins earned! Watch another ad to earn more.");
    setTimeout(() => setRewardedMsg(null), 5_000);
  }, []);

  useEffect(() => {
    if (activeTab !== "videos") return;
    setLoadingUploads(true);
    fetch("/api/ugc/uploads?userId=demo_user")
      .then((r) => r.json())
      .then((d) => setUploads(d.uploads ?? []))
      .catch(() => {})
      .finally(() => setLoadingUploads(false));
  }, [activeTab]);

  const tabs: { id: TabId; label: string; icon: typeof Upload }[] = [
    { id: "videos",   label: "My Videos",   icon: Upload },
    { id: "live",     label: "Live History", icon: Radio },
    { id: "earnings", label: "Earnings",     icon: Coins },
    { id: "safety",   label: "AI Safety",    icon: Shield },
  ];

  return (
    <Shell>
      <div className="container mx-auto px-4 py-8 max-w-6xl">
        {/* Header */}
        <div className="flex items-center justify-between mb-8 flex-wrap gap-4">
          <div>
            <h1 className="text-2xl font-bold text-white">Creator Studio</h1>
            <p className="text-sm text-white/40 mt-1">Manage your content, track safety, and earn coins</p>
          </div>
          <div className="flex gap-3">
            <Link
              href="/upload"
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-black font-bold text-sm hover:bg-primary/90 transition-colors"
            >
              <Upload className="w-4 h-4" /> Upload Video
            </Link>
            <Link
              href="/go-live"
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 text-white font-bold text-sm hover:bg-red-500 transition-colors"
            >
              <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
              Go Live
            </Link>
          </div>
        </div>

        {/* Quick stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
          {[
            { icon: Upload,   label: "Total Videos",   value: uploads.length, color: "text-blue-400" },
            { icon: Eye,      label: "Total Views",    value: uploads.reduce((s, v) => s + (v.viewCount ?? 0), 0), color: "text-emerald-400" },
            { icon: ThumbsUp, label: "Total Likes",    value: uploads.reduce((s, v) => s + (v.likeCount ?? 0), 0), color: "text-primary" },
            { icon: Coins,    label: "Coins Earned",   value: 0, color: "text-yellow-400" },
          ].map(({ icon: Icon, label, value, color }) => (
            <div key={label} className="p-4 rounded-2xl bg-zinc-900/60 border border-white/5 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center">
                <Icon className={cn("w-5 h-5", color)} />
              </div>
              <div>
                <p className="text-xl font-bold text-white">{value.toLocaleString()}</p>
                <p className="text-xs text-white/40">{label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex border-b border-white/5 mb-6 gap-1">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={cn(
                "flex items-center gap-2 px-4 py-3 text-sm font-semibold transition-colors border-b-2 -mb-px",
                activeTab === id
                  ? "border-primary text-primary"
                  : "border-transparent text-white/40 hover:text-white/70"
              )}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>

        {/* My Videos tab */}
        {activeTab === "videos" && (
          <div>
            {loadingUploads ? (
              <div className="flex justify-center py-16">
                <div className="w-8 h-8 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
              </div>
            ) : uploads.length === 0 ? (
              <div className="flex flex-col items-center py-16 gap-4">
                <div className="w-20 h-20 rounded-full bg-zinc-900 border border-white/5 flex items-center justify-center">
                  <Upload className="w-8 h-8 text-white/20" />
                </div>
                <div className="text-center">
                  <p className="text-white/50 font-medium">No videos yet</p>
                  <p className="text-white/30 text-sm mt-1">Upload your first video to get started</p>
                </div>
                <Link href="/upload" className="px-5 py-2.5 rounded-full bg-primary text-black font-bold text-sm">
                  Upload Now
                </Link>
              </div>
            ) : (
              <div className="space-y-3">
                {uploads.map((video) => {
                  const status = STATUS_ICON[video.moderationStatus] ?? STATUS_ICON.pending;
                  const StatusIcon = status.icon;
                  return (
                    <motion.div
                      key={video.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="flex items-center gap-4 p-4 rounded-2xl bg-zinc-900/60 border border-white/5 hover:border-white/10 transition-colors"
                    >
                      {/* Thumbnail placeholder */}
                      <div className="w-20 h-12 rounded-xl bg-zinc-800 flex items-center justify-center flex-shrink-0">
                        <Play className="w-5 h-5 text-white/20" />
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-sm text-white truncate">{video.title}</p>
                        <div className="flex items-center gap-3 mt-1 text-xs text-white/40">
                          <span className="flex items-center gap-1">
                            <Eye className="w-3 h-3" />{video.viewCount ?? 0}
                          </span>
                          <span className="flex items-center gap-1">
                            <ThumbsUp className="w-3 h-3" />{video.likeCount ?? 0}
                          </span>
                          {video.durationSeconds && (
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {Math.floor(video.durationSeconds / 60)}:{String(video.durationSeconds % 60).padStart(2, "0")}
                            </span>
                          )}
                          <span>{new Date(video.createdAt).toLocaleDateString()}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className={cn("flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border",
                          status.color,
                          video.moderationStatus === "approved"
                            ? "bg-emerald-950/50 border-emerald-500/30"
                            : video.moderationStatus === "rejected"
                              ? "bg-red-950/50 border-red-500/30"
                              : "bg-yellow-950/50 border-yellow-500/30"
                        )}>
                          <StatusIcon className="w-3 h-3" />
                          {status.label}
                        </span>
                        <span className="text-xs font-mono text-white/20 bg-white/5 px-2 py-1 rounded-lg">
                          Risk: {video.moderationScore}
                        </span>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Live History tab */}
        {activeTab === "live" && (
          <div className="flex flex-col items-center py-16 gap-4">
            <Radio className="w-12 h-12 text-white/10" />
            <p className="text-white/40">No live sessions yet</p>
            <Link href="/go-live" className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-red-600 text-white font-bold text-sm">
              <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
              Start Your First Stream
            </Link>
          </div>
        )}

        {/* Earnings tab */}
        {activeTab === "earnings" && (
          <div className="space-y-4">
            {/* Success toast */}
            {rewardedMsg && (
              <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/25 text-amber-300 text-sm font-medium text-center">
                {rewardedMsg}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[
                { label: "Total Coins", value: String(coinsBalance), sub: "From ads, gifts & views", icon: "🪙" },
                { label: "Withdrawable", value: `$${(coinsBalance * 0.001).toFixed(2)}`, sub: "Min. $10 to withdraw", icon: "💵" },
                { label: "Lifetime Earned", value: "$0.00", sub: "All-time total", icon: "📈" },
              ].map(({ label, value, sub, icon }) => (
                <div key={label} className="p-5 rounded-2xl bg-zinc-900/60 border border-white/5 text-center">
                  <div className="text-3xl mb-2">{icon}</div>
                  <p className="text-2xl font-bold text-white">{value}</p>
                  <p className="text-sm font-medium text-white/60 mt-1">{label}</p>
                  <p className="text-xs text-white/30 mt-0.5">{sub}</p>
                </div>
              ))}
            </div>

            {/*
             * Rewarded Interstitial CTA — Coins_Musarrat_Bibi
             * (ca-app-pub-4196491510867567/2579762572)
             * User explicitly opts in BEFORE the ad plays (policy requirement).
             * Reward amount is shown upfront. No forced ad viewing.
             */}
            <div className="p-5 rounded-2xl border border-amber-500/20 bg-gradient-to-br from-amber-950/30 to-zinc-900 flex flex-col sm:flex-row items-center gap-4">
              <div className="flex-shrink-0 w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/25 flex items-center justify-center">
                <Coins className="w-7 h-7 text-amber-400" />
              </div>
              <div className="flex-1 text-center sm:text-left">
                <p className="font-bold text-white text-base">Earn Coins by Watching Ads</p>
                <p className="text-white/50 text-sm mt-0.5">
                  Watch a short rewarded ad and earn <strong className="text-amber-300">+50 Coins</strong> instantly.
                  Max 2 ads every 5 minutes.
                </p>
              </div>
              <button
                onClick={() => setShowRewardedAd(true)}
                className="flex-shrink-0 flex items-center gap-2 px-5 py-3 rounded-xl font-bold text-black text-sm whitespace-nowrap"
                style={{ background: "linear-gradient(135deg, #f59e0b, #fbbf24)" }}
                data-testid="btn-watch-rewarded-ad"
              >
                <Coins className="w-4 h-4" />
                Watch Ad &amp; Earn
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-zinc-900/60 border border-white/5 text-center text-sm text-white/30">
              Upload videos and go live to earn more coins from your audience.
            </div>
          </div>
        )}

        {/* AI Safety tab */}
        {activeTab === "safety" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <PatrolRobot />
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-zinc-900/60 border border-white/5">
                <h3 className="font-bold text-white mb-3">Your Safety Record</h3>
                <div className="space-y-2">
                  {[["Strikes", "0 / 3"],["Account Status","Active ✅"],["Last Scan","Never flagged"],
                    ["Content Score","Clean 100%"]
                  ].map(([label, val]) => (
                    <div key={String(label)} className="flex justify-between text-sm">
                      <span className="text-white/40">{label}</span>
                      <span className="font-semibold text-white">{val}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="p-4 rounded-2xl bg-zinc-900/60 border border-white/5">
                <h3 className="font-bold text-white mb-3">AdMob Compliance</h3>
                {["All content scanned before publishing",
                  "NSFW filter active on all uploads",
                  "Copyright hash deduplication running",
                  "Background patrol bot scanning every 60s",
                  "Auto-ban on 3 policy violations",
                ].map((item) => (
                  <div key={item} className="flex items-center gap-2 py-1.5 text-sm text-white/50">
                    <CheckCircle className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                    {item}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Rewarded Interstitial overlay — Coins/Musarrat_Bibi unit */}
      {showRewardedAd && (
        <RewardedAd
          rewardCoins={50}
          rewardLabel="Karor Coins"
          onRewardGranted={handleRewardGranted}
          onDismiss={() => setShowRewardedAd(false)}
        />
      )}
    </Shell>
  );
}

export default function Studio() {
  return (
    <VIPGate module="studio" title="Creator Studio">
      <StudioContent />
    </VIPGate>
  );
}
