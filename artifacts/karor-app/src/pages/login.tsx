/**
 * Login — Global Stream authentication page.
 *
 * Methods:
 *   1. Mobile Number + OTP  (Twilio via Supabase — primary)
 *   2. Google / Gmail
 *   3. Facebook  (+ Instagram via same Meta login)
 *   4. Apple ID
 *   5. TikTok    (placeholder — pending TikTok Developer approval)
 */
import { useState, useRef, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Phone, ArrowLeft, RefreshCw, CheckCircle, AlertCircle, ChevronDown } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useLocation } from "wouter";

/* ── Country codes ────────────────────────────────────────────────────────── */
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
  { code: "+82",  flag: "🇰🇷", name: "South Korea"    },
  { code: "+81",  flag: "🇯🇵", name: "Japan"          },
  { code: "+86",  flag: "🇨🇳", name: "China"          },
];

const OTP_LENGTH = 6;
const RESEND_SECONDS = 60;

/* ── Social button config ─────────────────────────────────────────────────── */
type SocialProvider = "google" | "facebook" | "apple" | "tiktok";
interface SocialBtn {
  id:       SocialProvider;
  label:    string;
  subLabel?: string;
  bg:       string;
  text:     string;
  border?:  string;
  icon:     React.ReactNode;
  ready:    boolean;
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
    <svg width="18" height="18" viewBox="0 0 24 24">
      <defs>
        <linearGradient id="ig" x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#f09433"/>
          <stop offset="25%" stopColor="#e6683c"/>
          <stop offset="50%" stopColor="#dc2743"/>
          <stop offset="75%" stopColor="#cc2366"/>
          <stop offset="100%" stopColor="#bc1888"/>
        </linearGradient>
      </defs>
      <path fill="url(#ig)" d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
    </svg>
  );
}

/* ── OTP digit input ──────────────────────────────────────────────────────── */
function OtpInput({ value, onChange, disabled }: {
  value: string; onChange: (v: string) => void; disabled?: boolean;
}) {
  const inputs = useRef<(HTMLInputElement | null)[]>([]);

  const handleKey = (i: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !value[i] && i > 0) inputs.current[i - 1]?.focus();
  };

  const handleChange = (i: number, ch: string) => {
    const digit = ch.replace(/\D/g, "").slice(-1);
    const arr = value.split("");
    arr[i] = digit;
    const next = arr.join("").slice(0, OTP_LENGTH);
    onChange(next);
    if (digit && i < OTP_LENGTH - 1) inputs.current[i + 1]?.focus();
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, OTP_LENGTH);
    if (pasted) { onChange(pasted); inputs.current[Math.min(pasted.length, OTP_LENGTH - 1)]?.focus(); }
    e.preventDefault();
  };

  return (
    <div className="flex gap-2 justify-center">
      {Array.from({ length: OTP_LENGTH }).map((_, i) => (
        <input
          key={i}
          ref={el => { inputs.current[i] = el; }}
          type="text"
          inputMode="numeric"
          maxLength={1}
          value={value[i] ?? ""}
          disabled={disabled}
          onChange={e => handleChange(i, e.target.value)}
          onKeyDown={e => handleKey(i, e)}
          onPaste={i === 0 ? handlePaste : undefined}
          className="w-11 h-13 text-center text-xl font-bold rounded-xl border-2 bg-white/5 text-white transition-all focus:outline-none"
          style={{
            borderColor: value[i] ? "#a855f7" : "rgba(255,255,255,0.1)",
            boxShadow: value[i] ? "0 0 12px rgba(168,85,247,0.3)" : "none",
          }}
        />
      ))}
    </div>
  );
}

/* ── Main component ───────────────────────────────────────────────────────── */
type Step = "method" | "phone-entry" | "otp-verify" | "success";

export default function LoginPage() {
  const { signInWithGoogle, signInWithFacebook, signInWithApple, sendPhoneOtp, verifyPhoneOtp, isConfigured } = useAuth();
  const [, navigate] = useLocation();

  const [step,         setStep]         = useState<Step>("method");
  const [country,      setCountry]      = useState(COUNTRIES[0]);
  const [phoneNumber,  setPhoneNumber]  = useState("");
  const [otp,          setOtp]          = useState("");
  const [countdown,    setCountdown]    = useState(0);
  const [loading,      setLoading]      = useState(false);
  const [socialLoading,setSocialLoading]= useState<SocialProvider | null>(null);
  const [error,        setError]        = useState<string | null>(null);
  const [showCountry,  setShowCountry]  = useState(false);

  const fullPhone = `${country.code}${phoneNumber.replace(/\D/g, "")}`;

  /* ── Countdown timer ── */
  useEffect(() => {
    if (countdown <= 0) return;
    const t = setTimeout(() => setCountdown(c => c - 1), 1000);
    return () => clearTimeout(t);
  }, [countdown]);

  /* ── Auto-verify when all 6 digits entered ── */
  useEffect(() => {
    if (otp.length === OTP_LENGTH && step === "otp-verify") handleVerifyOtp();
  }, [otp]);

  const handleSendOtp = async () => {
    setError(null);
    const digits = phoneNumber.replace(/\D/g, "");
    if (digits.length < 7) { setError("Please enter a valid phone number"); return; }
    setLoading(true);
    const { error: err } = await sendPhoneOtp(fullPhone);
    setLoading(false);
    if (err) {
      if (err.message.includes("not configured") || err.message.includes("Supabase")) {
        setError("Phone OTP requires Supabase + Twilio setup. See the guide below.");
      } else {
        setError(err.message);
      }
      return;
    }
    setStep("otp-verify");
    setCountdown(RESEND_SECONDS);
  };

  const handleVerifyOtp = useCallback(async () => {
    if (otp.length < OTP_LENGTH || loading) return;
    setError(null);
    setLoading(true);
    const { error: err } = await verifyPhoneOtp(fullPhone, otp);
    setLoading(false);
    if (err) { setError("Incorrect code — please try again"); setOtp(""); return; }
    setStep("success");
    setTimeout(() => navigate("/"), 1500);
  }, [otp, fullPhone, loading]);

  const handleResend = async () => {
    if (countdown > 0) return;
    setOtp("");
    setError(null);
    setLoading(true);
    await sendPhoneOtp(fullPhone);
    setLoading(false);
    setCountdown(RESEND_SECONDS);
  };

  const handleSocial = async (provider: SocialProvider) => {
    setError(null);
    setSocialLoading(provider);
    let result: { error?: { message: string } } = {};
    if (provider === "google")   result = await signInWithGoogle();
    if (provider === "facebook") result = await signInWithFacebook();
    if (provider === "apple")    result = await signInWithApple();
    setSocialLoading(null);
    if (result.error) setError(result.error.message);
  };

  const SOCIAL_BTNS: SocialBtn[] = [
    {
      id: "google", label: "Continue with Google", ready: true,
      bg: "bg-white", text: "text-gray-800", border: "border border-gray-200/20",
      icon: <GoogleIcon />,
    },
    {
      id: "facebook", label: "Continue with Facebook", subLabel: "also Instagram",
      ready: true,
      bg: "bg-[#1877F2]", text: "text-white",
      icon: <div className="flex items-center gap-1.5"><FacebookIcon /><InstagramIcon /></div>,
    },
    {
      id: "apple", label: "Continue with Apple ID", ready: true,
      bg: "bg-black", text: "text-white", border: "border border-white/20",
      icon: <AppleIcon />,
    },
    {
      id: "tiktok", label: "Continue with TikTok", subLabel: "setup required",
      ready: false,
      bg: "bg-[#010101]", text: "text-white", border: "border border-white/10",
      icon: <TikTokIcon />,
    },
  ];

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10 relative overflow-hidden"
      style={{ background: "linear-gradient(135deg, #07070f 0%, #0d0d1a 50%, #07070f 100%)" }}>

      {/* Background glow */}
      <div className="pointer-events-none absolute inset-0"
        style={{ background: "radial-gradient(ellipse 70% 50% at 50% 0%, rgba(168,85,247,0.12) 0%, transparent 70%)" }} />

      {/* Logo */}
      <motion.div initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }}
        className="text-center mb-8 relative z-10">
        <div className="w-16 h-16 rounded-2xl mx-auto mb-3 overflow-hidden border-2"
          style={{ borderColor: "#D4AF37", boxShadow: "0 0 24px rgba(212,175,55,0.3)" }}>
          <img src={`${import.meta.env.BASE_URL}malik-riaz-godra.jpg`} alt="Malik Riaz Godra"
            className="w-full h-full object-cover object-top" />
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

          {/* ── Step: choose method ── */}
          {step === "method" && (
            <motion.div key="method"
              initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }}
              className="space-y-3">

              {/* Phone OTP — primary */}
              <button onClick={() => setStep("phone-entry")}
                className="w-full flex items-center gap-3 px-4 py-4 rounded-2xl font-bold text-white transition-all hover:scale-[1.02] active:scale-[0.98]"
                style={{
                  background: "linear-gradient(135deg, #7c3aed, #4f46e5)",
                  boxShadow: "0 0 24px rgba(124,58,237,0.4)",
                }}>
                <div className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center flex-shrink-0">
                  <Phone className="w-4 h-4" />
                </div>
                <div className="text-left">
                  <p className="text-sm font-bold">Mobile Number + OTP</p>
                  <p className="text-white/60 text-[10px] font-normal">Fastest · No password needed</p>
                </div>
                <span className="ml-auto text-[9px] font-bold px-2 py-0.5 rounded-full bg-yellow-400 text-black">FAST</span>
              </button>

              <div className="flex items-center gap-3 py-1">
                <div className="flex-1 h-px bg-white/8" />
                <span className="text-white/25 text-xs">or sign in with</span>
                <div className="flex-1 h-px bg-white/8" />
              </div>

              {/* Social buttons */}
              <div className="space-y-2.5">
                {SOCIAL_BTNS.map(btn => (
                  <button key={btn.id}
                    onClick={() => btn.ready ? handleSocial(btn.id) : undefined}
                    disabled={!btn.ready || !!socialLoading}
                    className={`w-full flex items-center gap-3 px-4 py-3.5 rounded-2xl font-semibold text-sm transition-all
                      ${btn.ready ? "hover:scale-[1.02] active:scale-[0.98]" : "opacity-50 cursor-not-allowed"}
                      ${btn.bg} ${btn.text} ${btn.border ?? ""}`}>
                    <div className="w-7 h-7 flex items-center justify-center flex-shrink-0">
                      {socialLoading === btn.id
                        ? <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                        : btn.icon}
                    </div>
                    <span className="flex-1 text-left">{btn.label}</span>
                    {btn.subLabel && (
                      <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full
                        ${btn.ready ? "bg-white/20 text-white" : "bg-white/10 text-white/50"}`}>
                        {btn.subLabel.toUpperCase()}
                      </span>
                    )}
                  </button>
                ))}
              </div>

              {error && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                  className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-red-500/10 border border-red-500/20">
                  <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                  <p className="text-red-400 text-xs">{error}</p>
                </motion.div>
              )}

              {!isConfigured && (
                <div className="px-3 py-2.5 rounded-xl bg-yellow-500/8 border border-yellow-500/20">
                  <p className="text-yellow-400/80 text-[10px] leading-relaxed">
                    <strong>Setup required:</strong> Add Supabase keys to Replit Secrets to activate all login methods.
                  </p>
                </div>
              )}

              <p className="text-white/15 text-[9px] text-center leading-relaxed pt-1">
                By continuing you agree to our Terms of Service and Privacy Policy.
                OAuth 2.0 · No passwords stored · GDPR compliant.
              </p>
            </motion.div>
          )}

          {/* ── Step: phone entry ── */}
          {step === "phone-entry" && (
            <motion.div key="phone"
              initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}
              className="space-y-4">

              <button onClick={() => { setStep("method"); setError(null); }}
                className="flex items-center gap-1.5 text-white/40 hover:text-white/70 text-sm transition-colors">
                <ArrowLeft className="w-4 h-4" /> Back
              </button>

              <div>
                <h2 className="text-white font-black text-xl">Enter your number</h2>
                <p className="text-white/40 text-sm mt-1">We'll send a 6-digit code by SMS</p>
              </div>

              {/* Country picker */}
              <div className="relative">
                <button onClick={() => setShowCountry(v => !v)}
                  className="w-full flex items-center gap-2 px-4 py-3 rounded-xl bg-white/5 border border-white/10 text-white text-sm hover:border-purple-500/40 transition-colors">
                  <span className="text-lg">{country.flag}</span>
                  <span className="font-medium">{country.name}</span>
                  <span className="text-white/40">{country.code}</span>
                  <ChevronDown className="w-4 h-4 text-white/30 ml-auto" />
                </button>
                {showCountry && (
                  <div className="absolute z-50 top-full mt-1 w-full max-h-48 overflow-y-auto rounded-xl bg-[#111] border border-white/10 shadow-2xl">
                    {COUNTRIES.map(c => (
                      <button key={c.code + c.name}
                        onClick={() => { setCountry(c); setShowCountry(false); }}
                        className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-white hover:bg-white/5 transition-colors">
                        <span className="text-base">{c.flag}</span>
                        <span>{c.name}</span>
                        <span className="ml-auto text-white/30 text-xs">{c.code}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Phone number input */}
              <div className="flex gap-2">
                <div className="flex items-center px-3 rounded-xl bg-white/5 border border-white/10 text-white/50 text-sm font-mono flex-shrink-0">
                  {country.code}
                </div>
                <input
                  type="tel"
                  placeholder="3XX XXXXXXX"
                  value={phoneNumber}
                  onChange={e => setPhoneNumber(e.target.value)}
                  onKeyDown={e => e.key === "Enter" && handleSendOtp()}
                  className="flex-1 px-4 py-3 rounded-xl bg-white/5 border border-white/10 text-white text-sm placeholder:text-white/25 focus:outline-none focus:border-purple-500/50 transition-colors font-mono tracking-wide"
                  autoFocus
                />
              </div>

              {error && (
                <div className="flex items-center gap-2 text-red-400 text-xs">
                  <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" /> {error}
                </div>
              )}

              <button onClick={handleSendOtp} disabled={loading || !phoneNumber.trim()}
                className="w-full py-3.5 rounded-2xl font-bold text-white text-sm transition-all hover:scale-[1.02] active:scale-[0.98] disabled:opacity-40 flex items-center justify-center gap-2"
                style={{ background: "linear-gradient(135deg, #7c3aed, #4f46e5)", boxShadow: "0 0 20px rgba(124,58,237,0.35)" }}>
                {loading
                  ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  : <><Phone className="w-4 h-4" /> Send OTP</>}
              </button>
            </motion.div>
          )}

          {/* ── Step: OTP verification ── */}
          {step === "otp-verify" && (
            <motion.div key="otp"
              initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}
              className="space-y-6">

              <button onClick={() => { setStep("phone-entry"); setError(null); setOtp(""); }}
                className="flex items-center gap-1.5 text-white/40 hover:text-white/70 text-sm transition-colors">
                <ArrowLeft className="w-4 h-4" /> Back
              </button>

              <div className="text-center">
                <h2 className="text-white font-black text-xl">Enter the code</h2>
                <p className="text-white/40 text-sm mt-1">
                  Sent to <span className="text-white/70 font-mono">{fullPhone}</span>
                </p>
              </div>

              <OtpInput value={otp} onChange={setOtp} disabled={loading} />

              {error && (
                <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}
                  className="flex items-center gap-2 justify-center text-red-400 text-xs">
                  <AlertCircle className="w-3.5 h-3.5" /> {error}
                </motion.div>
              )}

              <button onClick={handleVerifyOtp}
                disabled={otp.length < OTP_LENGTH || loading}
                className="w-full py-3.5 rounded-2xl font-bold text-white text-sm disabled:opacity-40 transition-all hover:scale-[1.02] active:scale-[0.98] flex items-center justify-center gap-2"
                style={{ background: "linear-gradient(135deg, #7c3aed, #4f46e5)", boxShadow: "0 0 20px rgba(124,58,237,0.35)" }}>
                {loading
                  ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  : "Verify & Sign In"}
              </button>

              <div className="text-center">
                {countdown > 0 ? (
                  <p className="text-white/30 text-xs">Resend code in <span className="text-white/60 font-mono">{countdown}s</span></p>
                ) : (
                  <button onClick={handleResend}
                    className="flex items-center gap-1.5 text-purple-400 text-xs mx-auto hover:text-purple-300 transition-colors">
                    <RefreshCw className="w-3.5 h-3.5" /> Resend code
                  </button>
                )}
              </div>
            </motion.div>
          )}

          {/* ── Step: success ── */}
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
      </motion.div>
    </div>
  );
}
