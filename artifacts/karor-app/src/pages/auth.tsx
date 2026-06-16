/**
 * Auth — Sign in / Sign up page for Malik.
 *
 * Supports:
 *   • Email + password sign-in / sign-up
 *   • Google OAuth (if enabled in Supabase dashboard)
 *   • Guest mode (continue without an account — limited features)
 *
 * When Supabase is not yet configured (env vars missing), shows a
 * "setup required" message so the developer knows what to do.
 */
import { useState } from "react";
import { motion } from "framer-motion";
import { Mail, Lock, User, Chrome, MessageSquare, ArrowRight, Eye, EyeOff, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { useLocation } from "wouter";

type Tab = "signin" | "signup";

export default function AuthPage() {
  const { signInWithEmail, signUpWithEmail, signInWithGoogle, setGuestName, isConfigured } = useAuth();
  const [, navigate] = useLocation();

  const [tab,       setTab]       = useState<Tab>("signin");
  const [email,     setEmail]     = useState("");
  const [password,  setPassword]  = useState("");
  const [name,      setName]      = useState("");
  const [showPw,    setShowPw]    = useState(false);
  const [loading,   setLoading]   = useState(false);
  const [error,     setError]     = useState<string | null>(null);
  const [guestName, setGuestInput]= useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (tab === "signin") {
        const { error: err } = await signInWithEmail(email, password);
        if (err) { setError(err.message); return; }
      } else {
        if (!name.trim()) { setError("Display name is required"); return; }
        const { error: err } = await signUpWithEmail(email, password, name.trim());
        if (err) { setError(err.message); return; }
      }
      navigate("/malik");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    const { error: err } = await signInWithGoogle();
    if (err) setError(err.message);
  };

  const handleGuest = () => {
    if (!guestName.trim()) return;
    setGuestName(guestName.trim());
    navigate("/malik");
  };

  return (
    <div className="min-h-screen bg-[#07070f] flex flex-col items-center justify-center px-4 py-12">
      {/* Logo */}
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        className="text-center mb-10"
      >
        <div className="w-16 h-16 rounded-2xl bg-purple-500/15 border border-purple-500/20 flex items-center justify-center mx-auto mb-4">
          <MessageSquare className="w-8 h-8 text-purple-400" />
        </div>
        <h1 className="text-3xl font-black text-white">Malik</h1>
        <p className="text-white/40 text-sm mt-1">E2EE Messaging & Video Calling</p>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="w-full max-w-sm space-y-4"
      >
        {/* Not configured warning */}
        {!isConfigured && (
          <div className="flex items-start gap-3 px-4 py-3 rounded-xl bg-yellow-500/8 border border-yellow-500/20">
            <AlertCircle className="w-4 h-4 text-yellow-400 flex-shrink-0 mt-0.5" />
            <div className="text-yellow-300/70 text-xs leading-relaxed">
              <strong className="text-yellow-300">Supabase not connected.</strong>
              {" "}Add <code className="bg-white/8 px-1 rounded">VITE_SUPABASE_URL</code> and{" "}
              <code className="bg-white/8 px-1 rounded">VITE_SUPABASE_ANON_KEY</code> in Replit Secrets,
              then restart the workflow. Guest mode is available below.
            </div>
          </div>
        )}

        {/* Tabs */}
        {isConfigured && (
          <>
            <div className="flex rounded-xl overflow-hidden border border-white/8">
              {(["signin", "signup"] as Tab[]).map(t => (
                <button
                  key={t}
                  onClick={() => { setTab(t); setError(null); }}
                  className={cn(
                    "flex-1 py-2.5 text-sm font-semibold transition-colors",
                    tab === t
                      ? "bg-purple-600 text-white"
                      : "bg-white/3 text-white/40 hover:text-white/60",
                  )}
                >
                  {t === "signin" ? "Sign In" : "Create Account"}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              {tab === "signup" && (
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/25" />
                  <input
                    type="text"
                    placeholder="Display name"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    maxLength={32}
                    className="w-full pl-9 pr-4 py-3 rounded-xl bg-white/5 border border-white/10 text-white text-sm placeholder:text-white/25 focus:outline-none focus:border-purple-500/50"
                  />
                </div>
              )}

              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/25" />
                <input
                  type="email"
                  placeholder="Email address"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  required
                  className="w-full pl-9 pr-4 py-3 rounded-xl bg-white/5 border border-white/10 text-white text-sm placeholder:text-white/25 focus:outline-none focus:border-purple-500/50"
                />
              </div>

              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/25" />
                <input
                  type={showPw ? "text" : "password"}
                  placeholder="Password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required
                  minLength={6}
                  className="w-full pl-9 pr-10 py-3 rounded-xl bg-white/5 border border-white/10 text-white text-sm placeholder:text-white/25 focus:outline-none focus:border-purple-500/50"
                />
                <button
                  type="button"
                  onClick={() => setShowPw(v => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-white/25 hover:text-white/50"
                >
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {error && (
                <p className="text-red-400 text-xs flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" /> {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading || !email || !password}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-500 text-white font-bold text-sm disabled:opacity-40 transition-opacity flex items-center justify-center gap-2"
              >
                {loading ? (
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <>{tab === "signin" ? "Sign In" : "Create Account"} <ArrowRight className="w-4 h-4" /></>
                )}
              </button>
            </form>

            {/* Google */}
            <div className="flex items-center gap-3">
              <div className="flex-1 h-px bg-white/8" />
              <span className="text-white/20 text-xs">or</span>
              <div className="flex-1 h-px bg-white/8" />
            </div>

            <button
              onClick={handleGoogle}
              className="w-full py-3 rounded-xl bg-white/5 border border-white/10 text-white text-sm font-medium hover:bg-white/8 transition-colors flex items-center justify-center gap-2"
            >
              <Chrome className="w-4 h-4 text-blue-400" /> Continue with Google
            </button>
          </>
        )}

        {/* Guest divider */}
        {isConfigured && (
          <div className="flex items-center gap-3 pt-2">
            <div className="flex-1 h-px bg-white/5" />
            <span className="text-white/15 text-xs">guest access</span>
            <div className="flex-1 h-px bg-white/5" />
          </div>
        )}

        {/* Guest mode */}
        <div className="space-y-2">
          <p className="text-white/30 text-xs text-center">
            {isConfigured
              ? "Continue without an account — messaging is local only"
              : "Use guest mode while Supabase is being configured"}
          </p>
          <div className="flex gap-2">
            <input
              value={guestName}
              onChange={e => setGuestInput(e.target.value)}
              onKeyDown={e => e.key === "Enter" && handleGuest()}
              placeholder="Display name for guest mode"
              maxLength={32}
              className="flex-1 px-3 py-2.5 rounded-xl bg-white/4 border border-white/8 text-white text-sm placeholder:text-white/20 focus:outline-none focus:border-white/20"
            />
            <button
              onClick={handleGuest}
              disabled={!guestName.trim()}
              className="px-4 py-2.5 rounded-xl bg-white/8 text-white/60 font-semibold text-sm hover:bg-white/12 disabled:opacity-30 transition-colors"
            >
              Go
            </button>
          </div>
        </div>

        <p className="text-white/12 text-[9px] text-center">
          Messages are end-to-end encrypted. Server stores only ciphertext.
          Powered by Supabase free tier — no credit card required.
        </p>
      </motion.div>
    </div>
  );
}
