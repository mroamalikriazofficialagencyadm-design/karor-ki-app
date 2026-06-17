/**
 * Login — Global Stream authentication page.
 *
 * OTP methods:
 *   • Email OTP  — Supabase (free, instant, no setup)
 *   • Phone OTP  — WhatsApp first (Meta Cloud API, green verified tick)
 *                  → SMS fallback (MSG91, "KAROR" sender ID)
 *
 * Social login: Google, Facebook (+Instagram), Apple
 */
import { useState, useRef, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Phone, Mail, ArrowLeft, RefreshCw, CheckCircle, AlertCircle, ChevronDown } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useLocation } from "wouter";

/* ── Country codes ───────────────────────────────────────────────────────────*/
const COUNTRIES = [
  { code: "+92",  flag: "🇵🇰", name: "Pakistan"      },
  { code: "+966", flag: "🇸🇦", name: "Saudi Arabia"   },
  { code: "+971", flag: "🇦🇪", name: "UAE"            },
  { code: "+1",   flag: "🇺🇸", name: "United States"  },
  { code: "+44",  flag: "🇬🇧", name: "United Kingdom" },
  { code: "+91",  flag: "🇮🇳", name: "India"          },
  { code: "+880", flag: "🇧🇩", name: "Bangladesh"     },
  { code: "+20",  flag: "🇪🇬", name: "Egypt"          },
  { code: "+90",  flag: "🇹🇷", name: "Turkey"         },
  { code: "+62",  flag: "🇮🇩", name: "Indonesia"      },
];

const OTP_LEN = 6;
const RESEND_S = 60;

/* ── Icons ───────────────────────────────────────────────────────────────────*/
function WhatsAppIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="#25D366">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
    </svg>
  );
}
function GoogleIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/>
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
    </svg>
  );
}
function FacebookIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="#1877F2">
      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
    </svg>
  );
}
function AppleIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="white">
      <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z"/>
    </svg>
  );
}
function TikTokIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="white">
      <path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 00-.79-.05 6.34 6.34 0 00-6.34 6.34 6.34 6.34 0 006.34 6.34 6.34 6.34 0 006.33-6.34V9.01a8.16 8.16 0 004.77 1.52V7.07a4.85 4.85 0 01-1-.38z"/>
    </svg>
  );
}
function InstagramIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24">
      <defs>
        <linearGradient id="ig2" x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#f09433"/>
          <stop offset="50%" stopColor="#dc2743"/>
          <stop offset="100%" stopColor="#bc1888"/>
        </linearGradient>
      </defs>
      <path fill="url(#ig2)" d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
    </svg>
  );
}

/* ── 6-digit OTP input ───────────────────────────────────────────────────────*/
function OtpInput({ value, onChange, disabled }: {
  value: string; onChange: (v: string) => void; disabled?: boolean;
}) {
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const handleKey = (i: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !value[i] && i > 0) inputs.current[i - 1]?.focus();
  };
  const handleChange = (i: number, ch: string) => {
    const d = ch.replace(/\D/g, "").slice(-1);
    const arr = value.split(""); arr[i] = d;
    onChange(arr.join("").slice(0, OTP_LEN));
    if (d && i < OTP_LEN - 1) inputs.current[i + 1]?.focus();
  };
  const handlePaste = (e: React.ClipboardEvent) => {
    const p = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, OTP_LEN);
    if (p) { onChange(p); inputs.current[Math.min(p.length, OTP_LEN - 1)]?.focus(); }
    e.preventDefault();
  };
  return (
    <div className="flex gap-2 justify-center">
      {Array.from({ length: OTP_LEN }).map((_, i) => (
        <input key={i} ref={el => { inputs.current[i] = el; }}
          type="text" inputMode="numeric" maxLength={1}
          value={value[i] ?? ""} disabled={disabled}
          onChange={e => handleChange(i, e.target.value)}
          onKeyDown={e => handleKey(i, e)}
          onPaste={i === 0 ? handlePaste : undefined}
          className="w-11 h-13 text-center text-xl font-bold rounded-xl border-2 bg-white/5 text-white transition-all focus:outline-none"
          style={{
            borderColor: value[i] ? "#a855f7" : "rgba(255,255,255,0.1)",
            boxShadow:   value[i] ? "0 0 12px rgba(168,85,247,0.3)" : "none",
          }}
        />
      ))}
    </div>
  );
}

/* ── Delivery channel pill ───────────────────────────────────────────────────*/
function ChannelPill({ channel }: { channel: "whatsapp" | "sms" | null }) {
  if (!channel) return null;
  const isWA = channel === "whatsapp";
  return (
    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold mx-auto"
      style={{
        background: isWA ? "rgba(37,211,102,0.12)" : "rgba(168,85,247,0.12)",
        color:      isWA ? "#25D366"                : "#c084fc",
        border:     `1px solid ${isWA ? "rgba(37,211,102,0.25)" : "rgba(168,85,247,0.25)"}`,
      }}>
      {isWA ? <WhatsAppIcon size={13} /> : <Phone className="w-3 h-3" />}
      {isWA ? "Verified WhatsApp message" : "SMS from KAROR"}
    </div>
  );
}

/* ── Types ───────────────────────────────────────────────────────────────────*/
type OtpMode  = "email" | "phone";
type Step     = "method" | "otp-verify" | "success";
type SocialId = "google" | "facebook" | "apple" | "tiktok";

/* ══════════════════════════════════════════════════════════════════════════
   MAIN COMPONENT
═══════════════════════════════════════════════════════════════════════════*/
export default function LoginPage() {
  const {
    hasSupabase,
    deliveryChannel,
    sendEmailOtp, verifyEmailOtp,
    sendPhoneOtp, verifyPhoneOtp,
    signInWithGoogle, signInWithFacebook, signInWithApple,
  } = useAuth();

  const [, navigate]       = useLocation();

  const [step,          setStep]          = useState<Step>("method");
  const [otpMode,       setOtpMode]       = useState<OtpMode>("email");
  const [email,         setEmail]         = useState("");
  const [country,       setCountry]       = useState(COUNTRIES[0]!);
  const [phoneNum,      setPhoneNum]      = useState("");
  const [otp,           setOtp]           = useState("");
  const [countdown,     setCountdown]     = useState(0);
  const [loading,       setLoading]       = useState(false);
  const [socialLoading, setSocialLoading] = useState<SocialId | null>(null);
  const [error,         setError]         = useState<string | null>(null);
  const [showCountry,   setShowCountry]   = useState(false);

  const fullPhone = `${country.code}${phoneNum.replace(/\D/g, "")}`;
  const sentTo    = otpMode === "email" ? email : fullPhone;

  /* ── Countdown ── */
  useEffect(() => {
    if (countdown <= 0) return;
    const t = setTimeout(() => setCountdown(c => c - 1), 1000);
    return () => clearTimeout(t);
  }, [countdown]);

  /* ── Auto-verify when all digits entered ── */
  useEffect(() => {
    if (otp.length === OTP_LEN && step === "otp-verify") handleVerify();
  }, [otp]);   // eslint-disable-line react-hooks/exhaustive-deps

  /* ── Send OTP ── */
  const handleSend = async () => {
    setError(null);
    setLoading(true);

    let result: { error?: { message: string } } = {};

    if (otpMode === "email") {
      if (!email.includes("@") || email.length < 5) {
        setError("Please enter a valid email address"); setLoading(false); return;
      }
      result = await sendEmailOtp(email);
    } else {
      const digits = phoneNum.replace(/\D/g, "");
      if (digits.length < 7) {
        setError("Please enter a valid phone number"); setLoading(false); return;
      }
      result = await sendPhoneOtp(fullPhone);
    }

    setLoading(false);
    if (result.error) { setError(result.error.message); return; }
    setStep("otp-verify");
    setCountdown(RESEND_S);
  };

  /* ── Verify OTP ── */
  const handleVerify = useCallback(async () => {
    if (otp.length < OTP_LEN || loading) return;
    setError(null);
    setLoading(true);

    let result: { error?: { message: string } } = {};
    if (otpMode === "email") result = await verifyEmailOtp(email, otp);
    else                     result = await verifyPhoneOtp(fullPhone, otp);

    setLoading(false);
    if (result.error) { setError("Incorrect code — please try again"); setOtp(""); return; }
    setStep("success");
    setTimeout(() => navigate("/"), 1500);
  }, [otp, loading, otpMode, email, fullPhone]);   // eslint-disable-line react-hooks/exhaustive-deps

  /* ── Resend ── */
  const handleResend = async () => {
    if (countdown > 0) return;
    setOtp(""); setError(null); setLoading(true);
    if (otpMode === "email") await sendEmailOtp(email);
    else                     await sendPhoneOtp(fullPhone);
    setLoading(false);
    setCountdown(RESEND_S);
  };

  /* ── Social ── */
  const handleSocial = async (id: SocialId) => {
    setError(null); setSocialLoading(id);
    let r: { error?: { message: string } } = {};
    if (id === "google")   r = await signInWithGoogle();
    if (id === "facebook") r = await signInWithFacebook();
    if (id === "apple")    r = await signInWithApple();
    setSocialLoading(null);
    if (r.error) setError(r.error.message);
  };

  /* ══════ RENDER ══════ */
  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10 relative overflow-hidden"
      style={{ background: "linear-gradient(135deg, #07070f 0%, #0d0d1a 50%, #07070f 100%)" }}>

      {/* Purple glow */}
      <div className="pointer-events-none absolute inset-0"
        style={{ background: "radial-gradient(ellipse 70% 50% at 50% 0%, rgba(168,85,247,0.12) 0%, transparent 70%)" }} />

      {/* Logo */}
      <motion.div initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }}
        className="text-center mb-8 relative z-10">
        <div className="w-16 h-16 rounded-2xl mx-auto mb-3 overflow-hidden border-2"
          style={{ borderColor: "#D4AF37", boxShadow: "0 0 24px rgba(212,175,55,0.3)" }}>
          <img src={`${import.meta.env.BASE_URL}malik-riaz-godra.jpg`}
            alt="Malik Riaz Godra" className="w-full h-full object-cover object-top" />
        </div>
        <h1 className="text-2xl font-black" style={{
          background: "linear-gradient(135deg, #fff 0%, #D4AF37 60%, #FFD700 100%)",
          WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", backgroundClip: "text",
        }}>Malik Riaz Godra</h1>
        <p className="text-white/40 text-xs mt-1">Global Stream · 195 Countries</p>
      </motion.div>

      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }} className="w-full max-w-sm relative z-10">

        <AnimatePresence mode="wait">

          {/* ════════ STEP: Choose method ════════ */}
          {step === "method" && (
            <motion.div key="method"
              initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }}
              className="space-y-3">

              {/* OTP mode toggle */}
              <div className="flex rounded-2xl bg-white/5 border border-white/8 p-1 gap-1">
                {(["email", "phone"] as OtpMode[]).map(mode => (
                  <button key={mode} onClick={() => setOtpMode(mode)}
                    className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-all"
                    style={otpMode === mode ? {
                      background: "linear-gradient(135deg, #7c3aed, #4f46e5)",
                      color: "white",
                      boxShadow: "0 0 16px rgba(124,58,237,0.35)",
                    } : { color: "rgba(255,255,255,0.4)" }}>
                    {mode === "email" ? <Mail className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
                    {mode === "email" ? "Email OTP" : "Phone OTP"}
                    {mode === "email" && (
                      <span className="text-[8px] font-bold px-1.5 py-0.5 rounded-full bg-green-500/20 text-green-400">FREE</span>
                    )}
                    {mode === "phone" && (
                      <span className="text-[8px] font-bold px-1.5 py-0.5 rounded-full"
                        style={{ background: "rgba(37,211,102,0.15)", color: "#25D366" }}>
                        WA+SMS
                      </span>
                    )}
                  </button>
                ))}
              </div>

              {/* ── Email OTP input ── */}
              {otpMode === "email" && (
                <motion.div key="email-input" initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                  className="space-y-3">
                  <input type="email" placeholder="your@email.com"
                    value={email} onChange={e => setEmail(e.target.value)}
                    onKeyDown={e => e.key === "Enter" && handleSend()}
                    className="w-full px-4 py-3.5 rounded-2xl bg-white/5 border border-white/10 text-white text-sm placeholder:text-white/25 focus:outline-none focus:border-purple-500/50 transition-colors"
                    autoFocus />
                  <button onClick={handleSend} disabled={loading || !email.trim()}
                    className="w-full py-3.5 rounded-2xl font-bold text-white text-sm disabled:opacity-40 flex items-center justify-center gap-2 transition-all hover:scale-[1.02] active:scale-[0.98]"
                    style={{ background: "linear-gradient(135deg, #7c3aed, #4f46e5)", boxShadow: "0 0 20px rgba(124,58,237,0.35)" }}>
                    {loading
                      ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      : <><Mail className="w-4 h-4" /> Send code to email</>}
                  </button>
                  <p className="text-white/30 text-[10px] text-center">
                    A 6-digit code will be sent to your email. Free, instant, no SMS cost.
                  </p>
                </motion.div>
              )}

              {/* ── Phone OTP input ── */}
              {otpMode === "phone" && (
                <motion.div key="phone-input" initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                  className="space-y-3">

                  {/* Delivery method info */}
                  <div className="px-3 py-2.5 rounded-2xl border text-xs space-y-1"
                    style={{ background: "rgba(37,211,102,0.05)", borderColor: "rgba(37,211,102,0.18)" }}>
                    <div className="flex items-center gap-2">
                      <WhatsAppIcon size={14} />
                      <span className="text-green-400 font-semibold">WhatsApp first</span>
                      <span className="text-white/30">→ falls back to SMS</span>
                    </div>
                    <p className="text-white/30 leading-relaxed">
                      OTP arrives from your <span className="text-green-400/80">Official Business Account</span> on WhatsApp,
                      or from <span className="text-purple-400/80">KAROR</span> via SMS.
                    </p>
                  </div>

                  {/* Country picker */}
                  <div className="relative">
                    <button onClick={() => setShowCountry(v => !v)}
                      className="w-full flex items-center gap-2 px-4 py-3 rounded-xl bg-white/5 border border-white/10 text-white text-sm hover:border-purple-500/30 transition-colors">
                      <span className="text-lg">{country.flag}</span>
                      <span className="font-medium">{country.name}</span>
                      <span className="text-white/40">{country.code}</span>
                      <ChevronDown className="w-4 h-4 text-white/30 ml-auto" />
                    </button>
                    {showCountry && (
                      <div className="absolute z-50 top-full mt-1 w-full max-h-48 overflow-y-auto rounded-xl bg-[#111] border border-white/10 shadow-2xl">
                        {COUNTRIES.map(c => (
                          <button key={c.code + c.name} onClick={() => { setCountry(c); setShowCountry(false); }}
                            className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-white hover:bg-white/5 transition-colors">
                            <span className="text-base">{c.flag}</span>
                            <span>{c.name}</span>
                            <span className="ml-auto text-white/30 text-xs">{c.code}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <div className="flex items-center px-3 rounded-xl bg-white/5 border border-white/10 text-white/50 text-sm font-mono flex-shrink-0">
                      {country.code}
                    </div>
                    <input type="tel" placeholder="3XX XXXXXXX"
                      value={phoneNum} onChange={e => setPhoneNum(e.target.value)}
                      onKeyDown={e => e.key === "Enter" && handleSend()}
                      className="flex-1 px-4 py-3 rounded-xl bg-white/5 border border-white/10 text-white text-sm placeholder:text-white/25 focus:outline-none focus:border-purple-500/50 transition-colors font-mono tracking-wide"
                      autoFocus />
                  </div>

                  <button onClick={handleSend}
                    disabled={loading || !phoneNum.trim()}
                    className="w-full py-3.5 rounded-2xl font-bold text-white text-sm disabled:opacity-40 flex items-center justify-center gap-2 transition-all hover:scale-[1.02] active:scale-[0.98]"
                    style={{ background: "linear-gradient(135deg, #7c3aed, #4f46e5)", boxShadow: "0 0 20px rgba(124,58,237,0.35)" }}>
                    {loading
                      ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      : <><WhatsAppIcon size={16} /> Send OTP via WhatsApp / SMS</>}
                  </button>
                </motion.div>
              )}

              {/* Divider */}
              <div className="flex items-center gap-3 py-1">
                <div className="flex-1 h-px bg-white/8" />
                <span className="text-white/25 text-xs">or sign in with</span>
                <div className="flex-1 h-px bg-white/8" />
              </div>

              {/* Social buttons */}
              <div className="space-y-2.5">
                {[
                  { id: "google"   as SocialId, label: "Continue with Google",   bg: "bg-white",     text: "text-gray-800", border: "border border-gray-200/20", icon: <GoogleIcon />,   ready: true,  badge: null },
                  { id: "facebook" as SocialId, label: "Continue with Facebook", bg: "bg-[#1877F2]", text: "text-white",   border: "",                         icon: <div className="flex items-center gap-1"><FacebookIcon /><InstagramIcon /></div>, ready: true, badge: "also Instagram" },
                  { id: "apple"    as SocialId, label: "Continue with Apple ID", bg: "bg-black",     text: "text-white",   border: "border border-white/20",   icon: <AppleIcon />,    ready: true,  badge: null },
                  { id: "tiktok"   as SocialId, label: "Continue with TikTok",   bg: "bg-[#010101]", text: "text-white",   border: "border border-white/10",   icon: <TikTokIcon />,   ready: false, badge: "setup required" },
                ].map(btn => (
                  <button key={btn.id}
                    onClick={() => btn.ready ? handleSocial(btn.id) : undefined}
                    disabled={!btn.ready || !!socialLoading}
                    className={`w-full flex items-center gap-3 px-4 py-3.5 rounded-2xl font-semibold text-sm transition-all
                      ${btn.ready ? "hover:scale-[1.02] active:scale-[0.98]" : "opacity-50 cursor-not-allowed"}
                      ${btn.bg} ${btn.text} ${btn.border}`}>
                    <div className="w-7 h-7 flex items-center justify-center flex-shrink-0">
                      {socialLoading === btn.id
                        ? <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                        : btn.icon}
                    </div>
                    <span className="flex-1 text-left">{btn.label}</span>
                    {btn.badge && (
                      <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-white/15">
                        {btn.badge.toUpperCase()}
                      </span>
                    )}
                  </button>
                ))}
              </div>

              {/* Error */}
              {error && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                  className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-red-500/10 border border-red-500/20">
                  <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                  <p className="text-red-400 text-xs">{error}</p>
                </motion.div>
              )}

              <p className="text-white/15 text-[9px] text-center leading-relaxed pt-1">
                By continuing you agree to our Terms of Service and Privacy Policy.
                OAuth 2.0 · No passwords stored · GDPR compliant.
              </p>
            </motion.div>
          )}

          {/* ════════ STEP: Verify OTP ════════ */}
          {step === "otp-verify" && (
            <motion.div key="verify"
              initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}
              className="space-y-6">

              <button onClick={() => { setStep("method"); setError(null); setOtp(""); }}
                className="flex items-center gap-1.5 text-white/40 hover:text-white/70 text-sm transition-colors">
                <ArrowLeft className="w-4 h-4" /> Back
              </button>

              <div className="text-center space-y-3">
                {/* Channel icon */}
                <div className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
                  style={{
                    background: otpMode === "phone" && deliveryChannel === "whatsapp"
                      ? "rgba(37,211,102,0.15)" : "rgba(124,58,237,0.2)",
                    border: `1px solid ${otpMode === "phone" && deliveryChannel === "whatsapp"
                      ? "rgba(37,211,102,0.3)" : "rgba(124,58,237,0.3)"}`,
                  }}>
                  {otpMode === "email"
                    ? <Mail className="w-6 h-6 text-purple-400" />
                    : deliveryChannel === "whatsapp"
                      ? <WhatsAppIcon size={24} />
                      : <Phone className="w-6 h-6 text-purple-400" />}
                </div>

                <div>
                  <h2 className="text-white font-black text-xl">Enter the code</h2>
                  <p className="text-white/40 text-sm mt-1">
                    Sent to <span className="text-white/70 font-mono">{sentTo}</span>
                  </p>
                </div>

                {/* Delivery channel pill */}
                {otpMode === "phone" && <ChannelPill channel={deliveryChannel} />}

                {otpMode === "email" && (
                  <p className="text-white/25 text-[10px]">Check your spam folder if it doesn't arrive</p>
                )}
              </div>

              <OtpInput value={otp} onChange={setOtp} disabled={loading} />

              {error && (
                <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}
                  className="flex items-center gap-2 justify-center text-red-400 text-xs">
                  <AlertCircle className="w-3.5 h-3.5" /> {error}
                </motion.div>
              )}

              <button onClick={handleVerify} disabled={otp.length < OTP_LEN || loading}
                className="w-full py-3.5 rounded-2xl font-bold text-white text-sm disabled:opacity-40 flex items-center justify-center gap-2 transition-all hover:scale-[1.02] active:scale-[0.98]"
                style={{ background: "linear-gradient(135deg, #7c3aed, #4f46e5)", boxShadow: "0 0 20px rgba(124,58,237,0.35)" }}>
                {loading
                  ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  : "Verify & Sign In →"}
              </button>

              <div className="text-center">
                {countdown > 0 ? (
                  <p className="text-white/30 text-xs">
                    Resend in <span className="font-mono text-white/60">{countdown}s</span>
                  </p>
                ) : (
                  <button onClick={handleResend}
                    className="flex items-center gap-1.5 text-purple-400 text-xs mx-auto hover:text-purple-300 transition-colors">
                    <RefreshCw className="w-3.5 h-3.5" /> Resend code
                  </button>
                )}
              </div>
            </motion.div>
          )}

          {/* ════════ STEP: Success ════════ */}
          {step === "success" && (
            <motion.div key="success"
              initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}
              className="text-center space-y-4 py-8">
              <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }}
                transition={{ type: "spring", stiffness: 200, delay: 0.1 }}>
                <CheckCircle className="w-16 h-16 text-green-400 mx-auto" />
              </motion.div>
              <h2 className="text-white font-black text-2xl">Welcome!</h2>
              <p className="text-white/50 text-sm">Taking you to Global Stream…</p>
            </motion.div>
          )}

        </AnimatePresence>

        {/* ── Suppress unused warning ── */}
        {false && hasSupabase && null}
      </motion.div>
    </div>
  );
}
