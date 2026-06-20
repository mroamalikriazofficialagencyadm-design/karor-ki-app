/**
 * HelpChatWidget — 24/7 Intelligent Help Center Chatbot
 *
 * Behaviour:
 *  1. Floating button (bottom-right, above mobile bottom nav)
 *  2. Opens animated chat panel
 *  3. Bot greets user + shows 6 quick-click topic cards
 *  4. Bot "types" (animated indicator) then sends a detailed help response
 *  5. User can confirm resolved OR escalate to a live ticket form
 *  6. Ticket submitted → POST /api/support/ticket → confirms with ticket ref
 *  7. User can also type free-text at any step (bot pattern-matches)
 *
 * No external AI API required — fully deterministic, zero running cost.
 */
import { useState, useRef, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  MessageCircle, X, Send, ChevronRight,
  CheckCircle, AlertCircle, Loader2, RotateCcw,
} from "lucide-react";
import { cn } from "@/lib/utils";

// ── Types ─────────────────────────────────────────────────────────────────────

type ChatState =
  | "welcome"
  | "helping"
  | "ask_resolved"
  | "escalating"
  | "submitting"
  | "submitted";

interface Message {
  id:           string;
  from:         "bot" | "user";
  text:         string;
  options?:     QuickOption[];
  isTyping?:    boolean;
  isResolved?:  boolean;
}

interface QuickOption {
  id:    string;
  emoji: string;
  label: string;
}

// ── Quick-option catalogue ─────────────────────────────────────────────────────

const QUICK_OPTIONS: QuickOption[] = [
  { id: "video_play",   emoji: "🎬", label: "Video not playing"      },
  { id: "live_stream",  emoji: "📡", label: "Live stream issues"      },
  { id: "upload",       emoji: "⬆️", label: "Upload problems"         },
  { id: "account",      emoji: "👤", label: "Account & sign in"       },
  { id: "bug",          emoji: "🐛", label: "Report a bug"            },
  { id: "other",        emoji: "💬", label: "Something else"          },
];

// ── Bot knowledge base ────────────────────────────────────────────────────────

const BOT_RESPONSES: Record<string, string> = {
  video_play: `**Video not playing? Here's how to fix it:**

1. 🔄 **Refresh the page** — tap F5 or pull to refresh on mobile.
2. 🌐 **Check your internet** — you need at least 2 Mbps for SD, 5 Mbps for HD.
3. 🧹 **Clear cache** — in your browser: Settings → Clear browsing data → Cached images.
4. 🔇 **Disable extensions** — ad blockers can sometimes interfere with video loading.
5. 🌍 **Region restriction** — some content is geo-locked; try the VPN tab in Settings.
6. 🔄 **Try a different browser** — Chrome and Firefox have the best compatibility.

If the video shows a grey screen, the source stream may be temporarily down — try again in 1-2 minutes.`,

  live_stream: `**Live stream not working? Try these steps:**

1. 📶 **Speed check** — Live HD needs at least 8 Mbps. Run a test at fast.com.
2. 🔁 **Refresh the stream** — tap the reload icon on the player or refresh the page.
3. 📉 **Lower the quality** — tap ⚙️ on the player → choose 480p or 360p.
4. ⏳ **Wait 30 seconds** — live streams can buffer briefly during peak hours.
5. 📺 **Try alternate feed** — on the Sports page, some channels have backup feeds.
6. 🕐 **Check schedule** — some live channels are not 24/7; check the schedule.

Our link-patrol bot auto-fixes dead streams every 60 seconds, so a brief outage usually resolves itself!`,

  upload: `**Upload issues? Here's what to check:**

1. 📁 **Format** — we support MP4, MOV, AVI, MKV, and WebM.
2. 📦 **File size** — max 500 MB per video. Larger files need compression first.
3. 🌐 **Connection** — do not close the tab during upload — it will restart.
4. 🔋 **Progress stuck?** — if the progress bar freezes above 90%, wait 2 minutes; it may be processing.
5. 🚫 **Upload rejected?** — our AI moderation checks for safe content. Ensure your video has no copyrighted music or NSFW content.
6. ✅ **After upload** — videos go into "Pending Review" for 1-5 minutes before going live.

Check the **Studio** page to see your upload status at any time.`,

  account: `**Account & sign-in help:**

1. 🔐 **Sign in** — tap "Sign In" (top-right corner) and choose Google or email.
2. 🔑 **Forgot password?** — tap "Sign In" → "Forgot password" → check your email.
3. 🚫 **Account suspended?** — if you received a suspension notice, submit a ticket below with your email address and we'll review it within 24 hours.
4. 📱 **Can't sign in on mobile?** — ensure pop-ups are allowed in your browser settings (Safari: Settings → Safari → Block Pop-ups → OFF).
5. 🔄 **Profile not loading?** — try signing out and back in.
6. 🌍 **Region mismatch?** — your account region is set automatically by IP. If incorrect, contact support.`,

  bug: `**Report a bug — thank you for helping us improve!**

To give our team the best chance of fixing it fast, please include:

• 📄 **Which page** were you on? (Home, Watch, Live, Sports, etc.)
• 👆 **What did you click** or do before the bug appeared?
• 💥 **What happened** vs. what you expected to happen?
• 📱 **Your device** — phone/tablet/desktop and browser name.
• 🕐 **When** did it happen? (approximate time)

Tap **"Create a ticket"** below and paste those details. Our team reviews all bug reports every day!`,

  other: `**No problem — I'll connect you with our support team.**

Our human support team is available Mon–Fri, 9 AM–6 PM (PKT).

You can also reach us at:
• 📧 **support@malikriaz.com**
• 🐦 **@MalikRiaz** on Twitter/X

Alternatively, fill in the form below and we'll get back to you within **24 hours** — even on weekends for urgent issues.`,
};

// ── Pattern-match on free-text ────────────────────────────────────────────────

function matchTopic(text: string): string | null {
  const t = text.toLowerCase();
  if (/play|video|watch|stream|buffer|stuck|load|grey|black|screen/.test(t)) return "video_play";
  if (/live|sport|channel|broadcast|feed|dead|offline/.test(t)) return "live_stream";
  if (/upload|file|format|size|progress|reject|moderat/.test(t)) return "upload";
  if (/account|login|sign|password|suspend|profile|email/.test(t)) return "account";
  if (/bug|error|crash|broken|glitch|wrong|issue|problem|fix/.test(t)) return "bug";
  return null;
}

// ── Unique IDs ─────────────────────────────────────────────────────────────────
let _msgId = 0;
const nextId = () => `msg-${++_msgId}`;

// ── Component ─────────────────────────────────────────────────────────────────

export function HelpChatWidget() {
  const [open, setOpen]           = useState(false);
  const [messages, setMessages]   = useState<Message[]>([]);
  const [chatState, setChatState] = useState<ChatState>("welcome");
  const [input, setInput]         = useState("");
  const [currentTopic, setTopic]  = useState<string | null>(null);
  const [ticketForm, setTicketForm] = useState({ name: "", email: "", message: "" });
  const [submitting, setSubmitting] = useState(false);
  const [ticketRef, setTicketRef]   = useState<string | null>(null);
  const [hasNewMsg, setHasNewMsg]   = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef  = useRef<HTMLInputElement>(null);

  // ── Auto-scroll to latest message ───────────────────────────────────────────
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // ── Flash notification on first open ────────────────────────────────────────
  useEffect(() => {
    const t = setTimeout(() => setHasNewMsg(true), 3000);
    return () => clearTimeout(t);
  }, []);

  // ── Initialise chat on first open ────────────────────────────────────────────
  useEffect(() => {
    if (!open || messages.length > 0) return;
    setHasNewMsg(false);

    // Welcome message with quick options
    setTimeout(() => {
      setMessages([{
        id:   nextId(),
        from: "bot",
        text: "👋 Hi there! I'm **Malik Riaz Support Bot**.\n\nHow can I help you today? Pick a topic or type your question:",
        options: QUICK_OPTIONS,
      }]);
    }, 300);
  }, [open, messages.length]);

  // ── Bot sends a typed-out reply ───────────────────────────────────────────────
  const botReply = useCallback((text: string, delay = 900, extra?: Partial<Message>) => {
    const typingId = nextId();
    setMessages((prev) => [...prev, { id: typingId, from: "bot", text: "", isTyping: true }]);

    setTimeout(() => {
      setMessages((prev) =>
        prev
          .filter((m) => m.id !== typingId)
          .concat({ id: nextId(), from: "bot", text, ...extra })
      );
    }, delay);
  }, []);

  // ── Handle quick-option click ─────────────────────────────────────────────────
  const handleOption = useCallback((opt: QuickOption) => {
    // Remove options from previous message
    setMessages((prev) => prev.map((m) => ({ ...m, options: undefined })));

    // User "clicked" message
    setMessages((prev) => [...prev, { id: nextId(), from: "user", text: `${opt.emoji} ${opt.label}` }]);
    setTopic(opt.id);
    setChatState("helping");

    if (opt.id === "other") {
      botReply("Sure! Let me open a ticket form for you.", 700);
      setTimeout(() => {
        botReply(
          "Please describe your issue below and we'll respond within 24 hours.",
          400,
          { isTyping: false },
        );
        setTicketForm((f) => ({ ...f, message: "" }));
        setChatState("escalating");
      }, 1400);
      return;
    }

    const response = BOT_RESPONSES[opt.id] ?? BOT_RESPONSES.other;
    botReply(response, 1000);
    setTimeout(() => {
      botReply("Did that solve your problem?", 500, { isResolved: true });
      setChatState("ask_resolved");
    }, 2200);
  }, [botReply]);

  // ── Handle free-text input ────────────────────────────────────────────────────
  const handleSend = useCallback(() => {
    const text = input.trim();
    if (!text) return;
    setInput("");

    setMessages((prev) => prev.map((m) => ({ ...m, options: undefined })));
    setMessages((prev) => [...prev, { id: nextId(), from: "user", text }]);

    const topic = matchTopic(text);
    if (topic && chatState !== "escalating") {
      setTopic(topic);
      setChatState("helping");
      const response = BOT_RESPONSES[topic];
      botReply(response, 1000);
      setTimeout(() => {
        botReply("Did that solve your problem?", 500, { isResolved: true });
        setChatState("ask_resolved");
      }, 2200);
    } else if (chatState === "ask_resolved" || chatState === "helping") {
      // User typed something instead of clicking yes/no — escalate
      botReply("Got it — let me get you connected with our support team.", 700);
      setTicketForm((f) => ({ ...f, message: text }));
      setTimeout(() => { setChatState("escalating"); }, 1000);
    } else {
      botReply("I'm not quite sure about that one — let me connect you with support.", 700);
      setTicketForm((f) => ({ ...f, message: text }));
      setTimeout(() => { setChatState("escalating"); }, 1000);
    }
  }, [input, chatState, botReply]);

  // ── Resolved / escalate buttons ───────────────────────────────────────────────
  const handleResolved = () => {
    setMessages((prev) => prev.map((m) => ({ ...m, isResolved: false })));
    setMessages((prev) => [...prev, { id: nextId(), from: "user", text: "✅ Yes, solved!" }]);
    botReply("Wonderful! Happy to help 🎉 Is there anything else I can help you with?", 700);
    setMessages((prev) => prev.map((m) => ({ ...m, options: undefined })));
    setTimeout(() => {
      setMessages((prev) => [...prev.slice(0, -1), {
        ...prev[prev.length - 1],
        options: QUICK_OPTIONS,
      }]);
      setChatState("welcome");
    }, 1800);
  };

  const handleEscalate = () => {
    setMessages((prev) => prev.map((m) => ({ ...m, isResolved: false })));
    setMessages((prev) => [...prev, { id: nextId(), from: "user", text: "❌ Need more help" }]);
    botReply("No worries! Let me create a support ticket for you.", 700);
    setTicketForm((f) => ({ ...f, message: f.message || `Issue with: ${currentTopic ?? "general"}` }));
    setTimeout(() => { setChatState("escalating"); }, 1200);
  };

  // ── Submit ticket ─────────────────────────────────────────────────────────────
  const handleSubmitTicket = async () => {
    if (!ticketForm.message.trim()) return;
    setSubmitting(true);
    setChatState("submitting");

    try {
      const res = await fetch(`${import.meta.env.BASE_URL}api/support/ticket`.replace(/\/+/g, "/").replace(":/", "://"), {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name:       ticketForm.name       || "Anonymous",
          email:      ticketForm.email      || null,
          category:   currentTopic          || "general",
          message:    ticketForm.message,
          botContext: currentTopic
            ? `User clicked option: ${currentTopic}` : "Free-text query",
        }),
      });

      const data = await res.json() as { ok?: boolean; ticketRef?: string; error?: string };

      if (!res.ok || !data.ok) throw new Error(data.error ?? "Failed");

      setTicketRef(data.ticketRef!);
      setMessages((prev) => [
        ...prev,
        {
          id:   nextId(),
          from: "bot",
          text: `✅ **Ticket ${data.ticketRef} created!**\n\nOur support team will review it and get back to you within **24 hours**.\n\n${ticketForm.email ? `We'll reply to **${ticketForm.email}**.` : "Tip: add your email next time so we can reply directly!"}`,
        },
      ]);
      setChatState("submitted");
    } catch {
      botReply("Sorry, I couldn't submit the ticket right now. Please email **support@malikriaz.com** directly.", 300);
      setChatState("escalating");
    } finally {
      setSubmitting(false);
    }
  };

  // ── Reset chat ────────────────────────────────────────────────────────────────
  const resetChat = () => {
    setMessages([]);
    setChatState("welcome");
    setTopic(null);
    setTicketForm({ name: "", email: "", message: "" });
    setTicketRef(null);
  };

  // ── Render message text (mini markdown: **bold**, newlines) ───────────────────
  const renderText = (text: string) => {
    return text.split("\n").map((line, i) => {
      const parts = line.split(/(\*\*[^*]+\*\*)/g);
      return (
        <span key={i}>
          {parts.map((p, j) =>
            p.startsWith("**") && p.endsWith("**")
              ? <strong key={j} className="text-white font-semibold">{p.slice(2, -2)}</strong>
              : <span key={j}>{p}</span>
          )}
          {i < text.split("\n").length - 1 && <br />}
        </span>
      );
    });
  };

  // ─────────────────────────────────────────────────────────────────────────────
  return (
    <>
      {/* ── Floating button ───────────────────────────────────────────────────── */}
      <div className="fixed bottom-[84px] md:bottom-6 right-4 md:right-6 z-50">
        <AnimatePresence>
          {!open && hasNewMsg && (
            <motion.div
              initial={{ opacity: 0, scale: 0, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0 }}
              className="absolute -top-10 right-0 whitespace-nowrap bg-[#1a1a2e] border border-yellow-500/30 text-yellow-300 text-xs font-medium px-3 py-1.5 rounded-full shadow-lg"
            >
              Need help? 👋
            </motion.div>
          )}
        </AnimatePresence>

        <motion.button
          whileHover={{ scale: 1.08 }}
          whileTap={{ scale: 0.94 }}
          onClick={() => setOpen((v) => !v)}
          className="relative w-14 h-14 rounded-full flex items-center justify-center shadow-[0_0_30px_rgba(234,179,8,0.35)] transition-shadow hover:shadow-[0_0_40px_rgba(234,179,8,0.55)]"
          style={{ background: "linear-gradient(135deg, #D4AF37, #FFD700)" }}
          aria-label="Help & Support"
        >
          <AnimatePresence mode="wait">
            {open
              ? <motion.div key="x"  initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 90, opacity: 0 }} transition={{ duration: 0.15 }}><X className="w-6 h-6 text-black" /></motion.div>
              : <motion.div key="msg" initial={{ rotate: 90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: -90, opacity: 0 }} transition={{ duration: 0.15 }}><MessageCircle className="w-6 h-6 text-black" /></motion.div>
            }
          </AnimatePresence>

          {/* Notification dot */}
          {!open && hasNewMsg && (
            <span className="absolute top-0 right-0 w-3.5 h-3.5 rounded-full bg-red-500 border-2 border-black animate-pulse" />
          )}
        </motion.button>
      </div>

      {/* ── Chat window ───────────────────────────────────────────────────────── */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 20 }}
            transition={{ type: "spring", stiffness: 400, damping: 30 }}
            className={cn(
              "fixed z-50 flex flex-col",
              "inset-x-3 bottom-[152px] top-20",          // mobile: near-full screen above bottom nav
              "md:inset-auto md:bottom-24 md:right-6",    // desktop: anchored bottom-right
              "md:w-[400px] md:h-[560px]",
            )}
          >
            <div className="flex flex-col h-full rounded-2xl overflow-hidden border border-white/12 shadow-2xl"
              style={{ background: "linear-gradient(160deg, #0f0f1a 0%, #13131f 100%)" }}>

              {/* ── Header ──────────────────────────────────────────────────── */}
              <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/8"
                style={{ background: "linear-gradient(90deg, rgba(212,175,55,0.12), rgba(255,215,0,0.06))" }}>
                <div className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0"
                  style={{ background: "linear-gradient(135deg, #D4AF37, #FFD700)" }}>
                  <MessageCircle className="w-4.5 h-4.5 text-black" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-white font-semibold text-sm leading-none">Malik Riaz Support</p>
                  <p className="text-green-400 text-[11px] mt-0.5 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse inline-block" />
                    Online · 24/7 instant replies
                  </p>
                </div>
                <button onClick={resetChat} className="p-1.5 rounded-lg text-white/30 hover:text-white/70 transition-colors" title="Restart chat">
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <button onClick={() => setOpen(false)} className="p-1.5 rounded-lg text-white/30 hover:text-white/70 transition-colors">
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* ── Messages ────────────────────────────────────────────────── */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 scroll-smooth">
                {messages.map((msg) => (
                  <div key={msg.id} className={cn("flex gap-2", msg.from === "user" ? "justify-end" : "justify-start")}>
                    {/* Bot avatar */}
                    {msg.from === "bot" && (
                      <div className="w-7 h-7 rounded-full flex-shrink-0 flex items-center justify-center text-xs mt-0.5"
                        style={{ background: "linear-gradient(135deg, #D4AF37, #FFD700)" }}>
                        🤖
                      </div>
                    )}

                    <div className={cn("max-w-[80%] flex flex-col gap-2", msg.from === "user" ? "items-end" : "items-start")}>
                      {/* Bubble */}
                      <div className={cn(
                        "px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed",
                        msg.from === "user"
                          ? "bg-primary/90 text-black font-medium rounded-br-sm"
                          : "bg-white/7 text-white/85 border border-white/8 rounded-bl-sm",
                        msg.isTyping && "py-3"
                      )}>
                        {msg.isTyping
                          ? <TypingDots />
                          : <p className="whitespace-pre-wrap">{renderText(msg.text)}</p>
                        }
                      </div>

                      {/* Quick option cards */}
                      {msg.options && (
                        <div className="grid grid-cols-2 gap-1.5 w-full max-w-[260px]">
                          {msg.options.map((opt) => (
                            <button
                              key={opt.id}
                              onClick={() => handleOption(opt)}
                              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-white/12 bg-white/5 hover:bg-white/10 hover:border-primary/40 text-white/80 hover:text-white text-xs font-medium transition-all text-left"
                            >
                              <span>{opt.emoji}</span>
                              <span className="truncate">{opt.label}</span>
                              <ChevronRight className="w-3 h-3 ml-auto flex-shrink-0 opacity-40" />
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Resolved / Escalate buttons */}
                      {msg.isResolved && (
                        <div className="flex gap-2 mt-1">
                          <button onClick={handleResolved}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-green-500/15 border border-green-500/25 text-green-400 hover:bg-green-500/25 text-xs font-semibold transition-all">
                            <CheckCircle className="w-3.5 h-3.5" /> Yes, solved!
                          </button>
                          <button onClick={handleEscalate}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500/20 text-xs font-semibold transition-all">
                            <AlertCircle className="w-3.5 h-3.5" /> Need more help
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {/* ── Ticket form (inline in chat) ─────────────────────────── */}
                {chatState === "escalating" && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-white/5 border border-white/12 rounded-2xl p-4 space-y-3"
                  >
                    <p className="text-xs font-bold text-yellow-400 flex items-center gap-1.5">
                      🎫 Create Support Ticket
                    </p>
                    <input
                      placeholder="Your name (optional)"
                      value={ticketForm.name}
                      onChange={(e) => setTicketForm((f) => ({ ...f, name: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white text-sm placeholder:text-white/25 focus:outline-none focus:border-primary/60 transition-colors"
                    />
                    <input
                      type="email"
                      placeholder="Email for reply (optional)"
                      value={ticketForm.email}
                      onChange={(e) => setTicketForm((f) => ({ ...f, email: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white text-sm placeholder:text-white/25 focus:outline-none focus:border-primary/60 transition-colors"
                    />
                    <textarea
                      placeholder="Describe your issue in detail…"
                      rows={3}
                      value={ticketForm.message}
                      onChange={(e) => setTicketForm((f) => ({ ...f, message: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white text-sm placeholder:text-white/25 focus:outline-none focus:border-primary/60 transition-colors resize-none"
                    />
                    <button
                      onClick={handleSubmitTicket}
                      disabled={!ticketForm.message.trim() || submitting}
                      className="w-full py-2.5 rounded-xl text-sm font-bold text-black disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-all"
                      style={{ background: "linear-gradient(135deg, #D4AF37, #FFD700)" }}
                    >
                      {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : "🎫 Submit Ticket"}
                    </button>
                  </motion.div>
                )}

                {/* Scroll anchor */}
                <div ref={bottomRef} />
              </div>

              {/* ── Input bar ───────────────────────────────────────────────── */}
              {chatState !== "submitted" && chatState !== "submitting" && chatState !== "escalating" && (
                <div className="px-3 py-3 border-t border-white/8">
                  <form
                    onSubmit={(e) => { e.preventDefault(); handleSend(); }}
                    className="flex items-center gap-2"
                  >
                    <input
                      ref={inputRef}
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      placeholder="Type your question…"
                      className="flex-1 px-4 py-2.5 rounded-2xl bg-white/6 border border-white/10 text-white text-sm placeholder:text-white/25 focus:outline-none focus:border-primary/50 transition-colors"
                    />
                    <button
                      type="submit"
                      disabled={!input.trim()}
                      className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 disabled:opacity-30 transition-opacity"
                      style={{ background: "linear-gradient(135deg, #D4AF37, #FFD700)" }}
                    >
                      <Send className="w-4 h-4 text-black" />
                    </button>
                  </form>
                </div>
              )}

              {/* Submitted state — new conversation prompt */}
              {chatState === "submitted" && (
                <div className="px-4 py-3 border-t border-white/8 flex items-center justify-between">
                  <p className="text-xs text-white/30">Ticket {ticketRef}</p>
                  <button
                    onClick={resetChat}
                    className="text-xs text-primary font-medium hover:text-yellow-300 transition-colors"
                  >
                    New conversation →
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

// ── Typing indicator — three bouncing dots ────────────────────────────────────
function TypingDots() {
  return (
    <div className="flex items-center gap-1.5 px-1">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="w-2 h-2 rounded-full bg-white/40"
          animate={{ y: [0, -5, 0] }}
          transition={{ duration: 0.7, repeat: Infinity, delay: i * 0.15, ease: "easeInOut" }}
        />
      ))}
    </div>
  );
}
