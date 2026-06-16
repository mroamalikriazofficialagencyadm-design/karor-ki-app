/**
 * AppWebView — Persistent in-app browser overlay.
 *
 * Architecture:
 *   • Always mounted in the React tree (never unmounted) so iframe session
 *     state (scroll position, form inputs, video progress) is preserved when
 *     the user switches bottom-nav tabs and comes back.
 *   • Visually hidden via transform/opacity when closed — the iframe src
 *     and DOM state are kept alive.
 *   • z-40: sits below BottomNav (z-50) and Header (z-50) so navigation
 *     is always reachable from any screen.
 *   • Bottom padding = 56px (BottomNav height) so content is never hidden
 *     behind the navigation bar.
 *
 * Modes:
 *   "reader"   — Gutenberg e-books: iframe loads perfectly (they allow embedding)
 *   "shopping" — Shows our in-app product card + store iframe attempt
 *   "browser"  — Generic URL loader with timeout fallback
 */
import { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X, RefreshCw, ChevronLeft, Globe, ShieldCheck,
  Star, TrendingUp, ShoppingCart, BookOpen, AlertCircle,
  Loader2, ExternalLink,
} from "lucide-react";
import { useWebView } from "@/context/WebViewContext";
import { cn } from "@/lib/utils";

// ── Constants ─────────────────────────────────────────────────────────────────

/** Height of the BottomNav bar in px — WebView content must not go below this */
const NAV_HEIGHT = 56;

/** After this many ms without an iframe onLoad, show the fallback screen */
const IFRAME_TIMEOUT_MS = 10_000;

const PLATFORM_COLORS: Record<string, string> = {
  amazon:     "#FF9900",
  aliexpress: "#FF4500",
  daraz:      "#F57224",
  noon:       "#F5C300",
};

const PLATFORM_LABELS: Record<string, string> = {
  amazon: "Amazon", aliexpress: "AliExpress", daraz: "Daraz", noon: "Noon",
};

// ── Iframe wrapper (persists across open/close) ───────────────────────────────

interface IframeProps {
  url:       string;
  title:     string;
  onLoaded:  () => void;
  onTimeout: () => void;
  active:    boolean;
}

function PersistentIframe({ url, title, onLoaded, onTimeout, active }: IframeProps) {
  const iframeRef  = useRef<HTMLIFrameElement>(null);
  const timerRef   = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadedRef  = useRef(false);
  const [key, setKey] = useState(0);

  // When URL changes, reset and start fresh
  useEffect(() => {
    if (!url) return;
    loadedRef.current = false;
    setKey(k => k + 1);

    timerRef.current = setTimeout(() => {
      if (!loadedRef.current) onTimeout();
    }, IFRAME_TIMEOUT_MS);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [url, onTimeout]);

  const handleLoad = useCallback(() => {
    loadedRef.current = true;
    if (timerRef.current) clearTimeout(timerRef.current);
    onLoaded();
  }, [onLoaded]);

  if (!url) return null;

  return (
    <iframe
      key={key}
      ref={iframeRef}
      src={url}
      title={title}
      className={cn("w-full h-full border-none bg-white", !active && "invisible")}
      onLoad={handleLoad}
      sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox"
      referrerPolicy="strict-origin-when-cross-origin"
    />
  );
}

// ── Shopping product header (shown above iframe in shopping mode) ─────────────

function ShoppingHeader({ meta, title }: { meta: NonNullable<ReturnType<typeof useWebView>["state"]["meta"]>; title: string }) {
  const gradient = meta.gradient ?? ["#1a1a2e", "#0d0d1f"];
  const platform = meta.platform ?? "amazon";

  return (
    <div
      className="flex-shrink-0 px-4 py-3 border-b border-white/10"
      style={{ background: `linear-gradient(135deg, ${gradient[0]}cc, ${gradient[1]}cc)` }}
    >
      <div className="flex items-center gap-3">
        {/* Emoji cover */}
        <div
          className="w-12 h-12 rounded-xl flex items-center justify-center text-2xl flex-shrink-0 border border-white/15"
          style={{ background: `linear-gradient(135deg, ${gradient[0]}, ${gradient[1]})` }}
        >
          {meta.emoji ?? "🛍️"}
        </div>

        {/* Product info */}
        <div className="flex-1 min-w-0">
          <p className="text-white font-bold text-sm leading-snug line-clamp-1">{title}</p>
          {meta.subtitle && (
            <p className="text-white/50 text-xs line-clamp-1">{meta.subtitle}</p>
          )}
          <div className="flex items-center gap-2 mt-0.5">
            {meta.price && (
              <span className="text-white font-semibold text-sm">{meta.price}</span>
            )}
            {meta.rating && (
              <div className="flex items-center gap-0.5">
                {[1,2,3,4,5].map(s => (
                  <Star key={s} className={cn("w-2.5 h-2.5", s <= Math.round(meta.rating!) ? "text-yellow-400 fill-yellow-400" : "text-white/20")} />
                ))}
              </div>
            )}
            {meta.platform && (
              <span className="text-[10px] font-semibold" style={{ color: PLATFORM_COLORS[platform] }}>
                {PLATFORM_LABELS[platform] ?? platform}
              </span>
            )}
          </div>
        </div>

        {meta.commission && (
          <div className="flex items-center gap-1 px-2 py-1 rounded-full bg-green-500/12 border border-green-500/20 text-green-400 text-[10px] font-semibold">
            <TrendingUp className="w-3 h-3" />{meta.commission}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Iframe-blocked fallback screen ────────────────────────────────────────────

function BlockedFallback({
  title, url, type, meta,
}: {
  title: string;
  url:   string;
  type:  string;
  meta?: NonNullable<ReturnType<typeof useWebView>["state"]["meta"]>;
}) {
  const platform     = meta?.platform ?? "store";
  const platformName = PLATFORM_LABELS[platform] ?? "Store";
  const gradient     = meta?.gradient ?? ["#1a1a2e", "#0d0d1f"];

  if (type === "shopping") {
    return (
      <div
        className="flex-1 flex flex-col items-center justify-center p-6 gap-5 overflow-y-auto"
        style={{ background: `linear-gradient(160deg, ${gradient[0]}, #0a0a12)` }}
      >
        {/* Large product display */}
        <div
          className="w-28 h-28 rounded-3xl flex items-center justify-center text-5xl border border-white/15 shadow-2xl"
          style={{ background: `linear-gradient(135deg, ${gradient[0]}, ${gradient[1]})` }}
        >
          {meta?.emoji ?? "🛍️"}
        </div>

        <div className="text-center max-w-xs">
          <h2 className="text-white font-bold text-xl mb-1">{title}</h2>
          {meta?.subtitle && (
            <p className="text-white/50 text-sm mb-2">{meta.subtitle}</p>
          )}
          {meta?.price && (
            <p className="text-2xl font-black text-white mb-3">{meta.price}</p>
          )}
          {meta?.description && (
            <p className="text-white/40 text-sm leading-relaxed line-clamp-3">{meta.description}</p>
          )}
        </div>

        {/* Tags */}
        {meta?.tags && meta.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 justify-center">
            {meta.tags.slice(0, 5).map(tag => (
              <span key={tag} className="text-xs text-white/35 bg-white/6 px-2.5 py-0.5 rounded-full border border-white/8">
                {tag}
              </span>
            ))}
          </div>
        )}

        {/* Disclosure */}
        <div className="flex items-start gap-2 px-4 py-3 rounded-xl bg-yellow-500/8 border border-yellow-500/15 text-xs text-yellow-300/70 max-w-xs">
          <ShieldCheck className="w-3.5 h-3.5 flex-shrink-0 mt-0.5 text-yellow-400" />
          <p>Affiliate link — we earn a small commission if you purchase, at no extra cost to you.</p>
        </div>

        {/* CTA */}
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-2 px-8 py-4 rounded-2xl text-black font-bold text-base w-full max-w-xs justify-center shadow-xl"
          style={{ background: `linear-gradient(135deg, #D4AF37, #FFD700)` }}
        >
          <ShoppingCart className="w-5 h-5" />
          Buy on {platformName}
        </a>

        <p className="text-white/20 text-xs text-center">
          Opens {platformName}'s secure checkout
        </p>
      </div>
    );
  }

  // Reader / browser fallback
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-6 gap-4">
      <AlertCircle className="w-12 h-12 text-red-400/70" />
      <div className="text-center">
        <p className="text-white/70 font-semibold text-base">Could not load in-app</p>
        <p className="text-white/30 text-sm mt-1">{title}</p>
      </div>
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-white/20 text-white/60 hover:text-white text-sm transition-colors"
      >
        <ExternalLink className="w-4 h-4" /> Open in Browser
      </a>
    </div>
  );
}

// ── Main AppWebView component ─────────────────────────────────────────────────

export function AppWebView() {
  const { state, closeWebView } = useWebView();
  const { isOpen, url, title, type, meta } = state;

  const [iframeStatus, setIframeStatus] = useState<"loading" | "loaded" | "blocked">("loading");
  const [iframeUrl, setIframeUrl]       = useState<string>("");

  // When a new URL is opened, reset iframe status
  useEffect(() => {
    if (isOpen && url && url !== iframeUrl) {
      setIframeUrl(url);
      // Shopping mode: show product info immediately (don't wait for iframe)
      setIframeStatus(type === "shopping" ? "blocked" : "loading");
    }
  }, [isOpen, url, type, iframeUrl]);

  // For reader mode: actually try the iframe
  const shouldShowIframe  = type === "reader" || type === "browser";
  const shouldShowBlocked = type === "shopping" || iframeStatus === "blocked";

  const handleIframeLoaded  = useCallback(() => setIframeStatus("loaded"),  []);
  const handleIframeTimeout = useCallback(() => setIframeStatus("blocked"), []);

  return (
    <>
      {/* ── Backdrop ────────────────────────────────────────────────────── */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            key="webview-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
            onClick={closeWebView}
          />
        )}
      </AnimatePresence>

      {/* ── Main panel — always mounted, visually toggled ────────────────── */}
      {/*
        We use inline style instead of AnimatePresence so the iframe is
        NEVER unmounted — session state (scroll, video, forms) is preserved
        when the user switches tabs and comes back.
      */}
      <div
        className={cn(
          "fixed left-0 right-0 z-40 flex flex-col rounded-t-3xl overflow-hidden border-t border-white/10 transition-all duration-400 ease-out",
          isOpen
            ? "bottom-0 opacity-100 translate-y-0 pointer-events-auto"
            : "bottom-0 opacity-0 translate-y-full pointer-events-none",
        )}
        style={{
          top:        isOpen ? "0px" : "100vh",
          paddingBottom: `${NAV_HEIGHT}px`,
          background: "#0a0a12",
          transition: "transform 0.35s cubic-bezier(0.32,0.72,0,1), opacity 0.25s, top 0s 0.35s",
          ...(isOpen ? { transition: "transform 0.35s cubic-bezier(0.32,0.72,0,1), opacity 0.25s" } : {}),
        }}
      >
        {/* ── Toolbar ───────────────────────────────────────────────────── */}
        <div className="flex items-center gap-2 px-3 py-2.5 border-b border-white/10 bg-[#0d0d1a] flex-shrink-0">
          {/* Mode icon */}
          <div className="w-7 h-7 rounded-lg flex items-center justify-center bg-white/8 flex-shrink-0">
            {type === "reader"   && <BookOpen  className="w-4 h-4 text-blue-400" />}
            {type === "shopping" && <ShoppingCart className="w-4 h-4 text-yellow-400" />}
            {type === "browser"  && <Globe     className="w-4 h-4 text-white/40" />}
          </div>

          {/* Title + URL */}
          <div className="flex-1 min-w-0">
            <p className="text-white/90 text-sm font-semibold truncate leading-none">{title}</p>
            {url && (
              <p className="text-white/25 text-[10px] truncate leading-none mt-0.5">
                {url.replace(/^https?:\/\//, "").split("/")[0]}
              </p>
            )}
          </div>

          {/* Controls */}
          <div className="flex items-center gap-1 flex-shrink-0">
            {/* Refresh — only for iframe modes */}
            {shouldShowIframe && iframeUrl && (
              <button
                onClick={() => { setIframeUrl(""); setTimeout(() => setIframeUrl(url), 50); setIframeStatus("loading"); }}
                className="w-8 h-8 flex items-center justify-center rounded-xl text-white/35 hover:text-white/70 hover:bg-white/8 transition-all"
                aria-label="Refresh"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            )}

            {/* Close */}
            <button
              onClick={closeWebView}
              className="w-8 h-8 flex items-center justify-center rounded-xl text-white/35 hover:text-white/70 hover:bg-white/10 transition-all"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* ── Shopping product header ───────────────────────────────────── */}
        {type === "shopping" && meta && (
          <ShoppingHeader meta={meta} title={title} />
        )}

        {/* ── Content area ─────────────────────────────────────────────── */}
        <div className="flex-1 relative overflow-hidden">

          {/* Loading spinner — shown while iframe is loading */}
          {iframeStatus === "loading" && shouldShowIframe && (
            <div className="absolute inset-0 flex flex-col items-center justify-center z-10 gap-3 bg-[#0a0a12]">
              <Loader2 className="w-8 h-8 text-primary animate-spin" />
              <p className="text-white/40 text-sm">Loading…</p>
              {type === "reader" && (
                <p className="text-white/20 text-xs">Powered by Project Gutenberg</p>
              )}
            </div>
          )}

          {/* Iframe — reader / browser modes */}
          {shouldShowIframe && iframeUrl && (
            <div className={cn("absolute inset-0", iframeStatus === "loaded" ? "block" : "invisible")}>
              <PersistentIframe
                url={iframeUrl}
                title={title}
                onLoaded={handleIframeLoaded}
                onTimeout={handleIframeTimeout}
                active={isOpen}
              />
            </div>
          )}

          {/* Blocked / Shopping fallback */}
          {shouldShowBlocked && (
            <div className="absolute inset-0 flex flex-col overflow-y-auto">
              <BlockedFallback
                title={title}
                url={iframeUrl || url}
                type={type}
                meta={meta}
              />
            </div>
          )}
        </div>
      </div>
    </>
  );
}

// ── Back-swipe gesture pill (visual affordance) ───────────────────────────────

export function WebViewDragHandle({ onClose }: { onClose: () => void }) {
  return (
    <div className="flex justify-center pt-2 pb-1 cursor-pointer" onClick={onClose}>
      <div className="w-10 h-1 rounded-full bg-white/20" />
    </div>
  );
}
