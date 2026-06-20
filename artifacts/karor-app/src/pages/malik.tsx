/**
 * Malik — E2EE Messaging & WebRTC Calling
 *
 * Auth:   Supabase Auth (real accounts) or guest UUID (offline/dev fallback).
 * Chat:   Supabase Realtime Broadcast for delivery + Postgres for persistence.
 *         Falls back to component state + custom WS when Supabase not configured.
 * Calls:  WebRTC DTLS-SRTP (mandatory E2EE) with Supabase Realtime signaling.
 * E2EE:   ECDH P-256 key exchange + AES-GCM-256 per message.
 *         Server stores ciphertext + IV only — cannot read any message.
 * VIP:    Free → 5 min/day audio calls. VIP → unlimited HD video calls.
 */
import { useState, useRef, useEffect, useCallback, useId } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  MessageSquare, Phone, Video, PhoneOff, Mic, MicOff,
  Camera, CameraOff, Send, Lock, Crown, ArrowLeft,
  UserCircle, Plus, Search, Wifi, WifiOff, AlertCircle,
  ChevronRight, LogIn, Shield, Globe, Smartphone,
  CheckCircle, XCircle, Check,
} from "lucide-react";
import { CountryCodePicker, type CountryCode, DEFAULT_COUNTRY, isoToFlag } from "@/components/ui/CountryCodePicker";
import { cn } from "@/lib/utils";
import { useSubscription } from "@/context/SubscriptionContext";
import { useAuth } from "@/context/AuthContext";
import { useWebRTC } from "@/hooks/useWebRTC";
import { supabase, isSupabaseConfigured, type DbMalikMessage } from "@/lib/supabase";
import { Header } from "@/components/layout/Header";
import { BottomNav } from "@/components/layout/BottomNav";
import { useLocation } from "wouter";
import { VIPGate } from "@/components/VIPGate";

const BASE = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
const api  = (p: string) => `${BASE}/api${p}`;

// ── E2EE helpers ──────────────────────────────────────────────────────────────

async function generateKeyPair(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveKey"]);
}
async function exportPublicKey(key: CryptoKey): Promise<string> {
  return JSON.stringify(await crypto.subtle.exportKey("jwk", key));
}
async function importPublicKey(jwkStr: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("jwk", JSON.parse(jwkStr) as JsonWebKey, { name: "ECDH", namedCurve: "P-256" }, true, []);
}
async function deriveSharedKey(priv: CryptoKey, pub: CryptoKey): Promise<CryptoKey> {
  return crypto.subtle.deriveKey({ name: "ECDH", public: pub }, priv, { name: "AES-GCM", length: 256 }, false, ["encrypt","decrypt"]);
}
async function encryptMsg(key: CryptoKey, text: string): Promise<{ ct: string; iv: string }> {
  const iv  = crypto.getRandomValues(new Uint8Array(12));
  const buf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(text));
  return { ct: btoa(String.fromCharCode(...new Uint8Array(buf))), iv: btoa(String.fromCharCode(...iv)) };
}
async function decryptMsg(key: CryptoKey, ct: string, iv64: string): Promise<string> {
  const buf = Uint8Array.from(atob(ct),  c => c.charCodeAt(0));
  const iv  = Uint8Array.from(atob(iv64), c => c.charCodeAt(0));
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, buf));
}

// ── Types ─────────────────────────────────────────────────────────────────────

interface Contact { id: string; displayName: string; publicKey?: string }
interface ChatMsg  { id: string; senderId: string; text: string; createdAt: Date }

const CONTACTS_KEY = "malik_contacts_v2";
const KEYPAIR_KEY  = "malik_keypair_jwk";

function loadContacts(): Contact[] {
  try { return JSON.parse(localStorage.getItem(CONTACTS_KEY) ?? "[]") as Contact[]; } catch { return []; }
}
function saveContacts(c: Contact[]) { localStorage.setItem(CONTACTS_KEY, JSON.stringify(c)); }
function fmtTime(s: number) { return `${Math.floor(s/60)}:${(s%60).toString().padStart(2,"0")}`; }

// ── Avatar color helper ────────────────────────────────────────────────────────
const AVATAR_COLORS = ["#7c3aed","#2563eb","#059669","#d97706","#dc2626","#0891b2","#7e22ce","#0d9488","#b45309","#1d4ed8"];
function avatarColor(name: string): string {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % AVATAR_COLORS.length;
  return AVATAR_COLORS[h]!;
}

// ── Message time formatter ─────────────────────────────────────────────────────
function fmtMsgTime(d: Date): string {
  const now  = new Date();
  const diff = now.getTime() - d.getTime();
  if (diff < 86_400_000) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (diff < 604_800_000) return d.toLocaleDateString([], { weekday: "short" });
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

// ── Google icon ────────────────────────────────────────────────────────────────
function GoogleIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/>
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
    </svg>
  );
}

// ── Incoming call overlay ─────────────────────────────────────────────────────

function IncomingCallOverlay({ caller, callType, onAccept, onReject }: {
  caller: string; callType: "audio" | "video";
  onAccept: () => void; onReject: () => void;
}) {
  return (
    <motion.div initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 backdrop-blur-xl">
      <motion.div initial={{ scale:0.8, y:40 }} animate={{ scale:1, y:0 }}
        className="flex flex-col items-center gap-6 p-8">
        <div className="w-24 h-24 rounded-full bg-white/10 border-4 border-white/20 flex items-center justify-center">
          <UserCircle className="w-16 h-16 text-white/60" />
        </div>
        <div className="text-center">
          <p className="text-white font-bold text-2xl">{caller}</p>
          <p className="text-white/50 text-sm mt-1 flex items-center gap-1.5 justify-center">
            {callType === "video" ? <Video className="w-3.5 h-3.5"/> : <Phone className="w-3.5 h-3.5"/>}
            Incoming {callType} call…
          </p>
          <p className="text-white/25 text-xs mt-2 flex items-center gap-1 justify-center">
            <Lock className="w-3 h-3"/> DTLS-SRTP Encrypted
          </p>
        </div>
        <div className="flex items-center gap-8">
          <button onClick={onReject} className="w-16 h-16 rounded-full bg-red-500 flex items-center justify-center hover:bg-red-400 transition-colors">
            <PhoneOff className="w-7 h-7 text-white"/>
          </button>
          <button onClick={onAccept} className="w-16 h-16 rounded-full bg-emerald-500 flex items-center justify-center hover:bg-emerald-400 transition-colors">
            {callType === "video" ? <Video className="w-7 h-7 text-white"/> : <Phone className="w-7 h-7 text-white"/>}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ── Active call view ──────────────────────────────────────────────────────────

function ActiveCallView({ peerName, callType, callState, callSeconds, localStream, remoteStream,
  isMuted, isCameraOff, onToggleMute, onToggleCamera, onHangUp }: {
  peerName: string; callType: "audio"|"video"; callState: string;
  callSeconds: number; localStream: MediaStream|null; remoteStream: MediaStream|null;
  isMuted: boolean; isCameraOff: boolean;
  onToggleMute: ()=>void; onToggleCamera: ()=>void; onHangUp: ()=>void;
}) {
  const localRef  = useRef<HTMLVideoElement>(null);
  const remoteRef = useRef<HTMLVideoElement>(null);

  useEffect(() => { if (localRef.current  && localStream)  localRef.current.srcObject  = localStream;  }, [localStream]);
  useEffect(() => { if (remoteRef.current && remoteStream) remoteRef.current.srcObject = remoteStream; }, [remoteStream]);

  return (
    <motion.div initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }}
      className="fixed inset-0 z-[55] bg-black flex flex-col">
      {callType === "video" && remoteStream
        ? <video ref={remoteRef} autoPlay playsInline className="absolute inset-0 w-full h-full object-cover"/>
        : <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0a0a12] gap-4">
            <div className="w-24 h-24 rounded-full bg-white/8 flex items-center justify-center">
              <UserCircle className="w-16 h-16 text-white/30"/>
            </div>
            <p className="text-white font-bold text-2xl">{peerName}</p>
            <p className="text-white/40 text-sm">
              {callState === "calling" ? "Calling…" : callState === "connected" ? fmtTime(callSeconds) : "Connecting…"}
            </p>
          </div>
      }
      {callType === "video" && localStream && !isCameraOff && (
        <div className="absolute bottom-28 right-4 w-28 h-40 rounded-xl overflow-hidden border-2 border-white/20">
          <video ref={localRef} autoPlay muted playsInline className="w-full h-full object-cover"/>
        </div>
      )}
      <div className="absolute top-0 inset-x-0 p-6 bg-gradient-to-b from-black/60 to-transparent">
        <p className="text-white font-bold text-lg text-center">{peerName}</p>
        <p className="text-white/50 text-sm text-center">{callState === "connected" ? fmtTime(callSeconds) : "Connecting…"}</p>
        <p className="text-white/20 text-xs text-center flex items-center justify-center gap-1 mt-1">
          <Shield className="w-3 h-3"/> DTLS-SRTP E2EE
        </p>
      </div>
      <div className="absolute bottom-0 inset-x-0 p-8 bg-gradient-to-t from-black/80 to-transparent">
        <div className="flex items-center justify-center gap-6">
          <button onClick={onToggleMute}
            className={cn("w-14 h-14 rounded-full flex items-center justify-center transition-colors",
              isMuted ? "bg-red-500/80" : "bg-white/15 hover:bg-white/25")}>
            {isMuted ? <MicOff className="w-6 h-6 text-white"/> : <Mic className="w-6 h-6 text-white"/>}
          </button>
          <button onClick={onHangUp} className="w-16 h-16 rounded-full bg-red-500 flex items-center justify-center hover:bg-red-400 transition-colors">
            <PhoneOff className="w-7 h-7 text-white"/>
          </button>
          {callType === "video" && (
            <button onClick={onToggleCamera}
              className={cn("w-14 h-14 rounded-full flex items-center justify-center transition-colors",
                isCameraOff ? "bg-red-500/80" : "bg-white/15 hover:bg-white/25")}>
              {isCameraOff ? <CameraOff className="w-6 h-6 text-white"/> : <Camera className="w-6 h-6 text-white"/>}
            </button>
          )}
        </div>
      </div>
    </motion.div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

function MalikContent() {
  const {
    userId, displayName, setGuestName, isGuest,
    hasSupabase: isConfigured,
    sendPhoneOtp, verifyPhoneOtp, signInWithGoogle,
  } = useAuth();
  const recaptchaId = useId().replace(/:/g, "rp");
  const { features, subStatus } = useSubscription();
  const [, navigate] = useLocation();

  // ── Welcome screen auth state ──────────────────────────────────────────────
  type PhoneStep = "input" | "otp" | "name";
  type AuthLoading = "google" | "phone" | "phone-verify" | null;
  const [setupName,         setSetupName]         = useState("");
  const [phoneStep,         setPhoneStep]         = useState<PhoneStep>("input");
  const [phoneCountry,      setPhoneCountry]      = useState<CountryCode>(DEFAULT_COUNTRY);
  const [phoneNum,          setPhoneNum]          = useState("");
  const [phoneOtp,          setPhoneOtp]          = useState("");
  const [phoneError,        setPhoneError]        = useState<string | null>(null);
  const [authLoading,       setAuthLoading]       = useState<AuthLoading>(null);
  const [otpCountdown,      setOtpCountdown]      = useState(0);
  const otpInputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const showSetup = !displayName;

  // ── Contact / room state ───────────────────────────────────────────────────
  const [contacts,       setContacts]       = useState<Contact[]>(loadContacts);
  const [activeContact,  setActiveContact]  = useState<Contact | null>(null);
  const [messages,       setMessages]       = useState<Map<string, ChatMsg[]>>(new Map());
  const [inputText,      setInputText]      = useState("");
  const [showAddContact, setShowAddContact] = useState(false);
  const [newContactId,   setNewContactId]   = useState("");
  const [newContactName, setNewContactName] = useState("");
  const [sharedKeys,     setSharedKeys]     = useState<Map<string, CryptoKey>>(new Map());
  const [myKeyPair,      setMyKeyPair]      = useState<CryptoKeyPair | null>(null);
  const msgEndRef = useRef<HTMLDivElement>(null);

  // ── OTP countdown ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (otpCountdown <= 0) return;
    const t = setTimeout(() => setOtpCountdown(c => c - 1), 1000);
    return () => clearTimeout(t);
  }, [otpCountdown]);

  // ── Auth handlers (welcome screen) ────────────────────────────────────────
  const handleGoogleLogin = useCallback(async () => {
    setAuthLoading("google");
    setPhoneError(null);
    const { error } = await signInWithGoogle();
    if (error) { setPhoneError(error.message); setAuthLoading(null); }
    // On success Supabase OAuth redirects — page reloads automatically
  }, [signInWithGoogle]);

  const handleSendPhoneOtp = useCallback(async () => {
    const digits = phoneNum.replace(/\D/g, "");
    if (digits.length < 7) return;
    setPhoneError(null);
    setAuthLoading("phone");
    const full = `${phoneCountry.dial}${digits}`;
    const { error } = await sendPhoneOtp(full, `rcv-${recaptchaId}`);
    setAuthLoading(null);
    if (error) { setPhoneError(error.message); return; }
    setPhoneStep("otp");
    setOtpCountdown(60);
  }, [phoneNum, phoneCountry, sendPhoneOtp, recaptchaId]);

  const handleVerifyPhoneOtp = useCallback(async () => {
    if (phoneOtp.length < 6) return;
    setPhoneError(null);
    setAuthLoading("phone-verify");
    const { error } = await verifyPhoneOtp(phoneOtp);
    setAuthLoading(null);
    if (error) { setPhoneError("Incorrect code — please try again"); setPhoneOtp(""); return; }
    setPhoneStep("name");
  }, [phoneOtp, verifyPhoneOtp]);

  const handleResendOtp = useCallback(async () => {
    if (otpCountdown > 0) return;
    setPhoneOtp(""); setPhoneError(null);
    setAuthLoading("phone");
    const { error } = await sendPhoneOtp(`${phoneCountry.dial}${phoneNum}`, `rcv-${recaptchaId}`);
    setAuthLoading(null);
    if (error) { setPhoneError(error.message); return; }
    setOtpCountdown(60);
  }, [otpCountdown, sendPhoneOtp, phoneCountry, phoneNum, recaptchaId]);

  // ── Generate / restore E2EE key pair ──────────────────────────────────────
  useEffect(() => {
    if (!displayName) return;
    const stored = localStorage.getItem(KEYPAIR_KEY);
    if (stored) {
      const { privateJwk, publicJwk } = JSON.parse(stored) as { privateJwk: JsonWebKey; publicJwk: JsonWebKey };
      Promise.all([
        crypto.subtle.importKey("jwk", privateJwk, { name:"ECDH", namedCurve:"P-256" }, true, ["deriveKey"]),
        crypto.subtle.importKey("jwk", publicJwk,  { name:"ECDH", namedCurve:"P-256" }, true, []),
      ]).then(([priv, pub]) => setMyKeyPair({ privateKey: priv, publicKey: pub }));
    } else {
      void generateKeyPair().then(async kp => {
        const priv = await crypto.subtle.exportKey("jwk", kp.privateKey);
        const pub  = await crypto.subtle.exportKey("jwk", kp.publicKey);
        localStorage.setItem(KEYPAIR_KEY, JSON.stringify({ privateJwk: priv, publicJwk: pub }));
        setMyKeyPair(kp);
      });
    }
  }, [displayName]);

  // ── Load Supabase message history when room selected ──────────────────────
  useEffect(() => {
    if (!activeContact || !isSupabaseConfigured || !supabase) return;
    const sb = supabase;
    const roomId = `${[userId, activeContact.id].sort().join("--")}`;

    const load = async () => {
      const { data } = await sb
        .from("malik_messages")
        .select("*")
        .eq("room_id", roomId)
        .order("created_at", { ascending: true })
        .limit(50);

      if (!data?.length) return;
      const key = await ensureSharedKey(activeContact);
      if (!key) return;

      const decrypted = await Promise.all(
        (data as DbMalikMessage[]).map(async row => {
          try {
            const text = await decryptMsg(key, row.encrypted_content, row.iv);
            return { id: String(row.id), senderId: row.sender_id, text, createdAt: new Date(row.created_at) };
          } catch { return null; }
        })
      );
      setMessages(m => new Map(m).set(activeContact.id, decrypted.filter(Boolean) as ChatMsg[]));
    };

    void load();

    // Subscribe to new messages via Supabase Realtime
    const sub = sb
      .channel(`msgs:${roomId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "malik_messages", filter: `room_id=eq.${roomId}` },
        async (payload: { new: DbMalikMessage }) => {
          if (payload.new.sender_id === userId) return; // already shown locally
          const key = await ensureSharedKey(activeContact);
          if (!key) return;
          try {
            const text = await decryptMsg(key, payload.new.encrypted_content, payload.new.iv);
            const msg: ChatMsg = { id: String(payload.new.id), senderId: payload.new.sender_id, text, createdAt: new Date(payload.new.created_at) };
            setMessages(m => { const prev = m.get(activeContact.id) ?? []; return new Map(m).set(activeContact.id, [...prev, msg]); });
          } catch { /* decrypt failed */ }
        }
      )
      .subscribe();

    return () => { void sb.removeChannel(sub); };
  }, [activeContact?.id, userId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-scroll
  useEffect(() => { msgEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, activeContact]);

  // ── Derive shared E2EE key ─────────────────────────────────────────────────
  const ensureSharedKey = useCallback(async (contact: Contact): Promise<CryptoKey | null> => {
    if (sharedKeys.has(contact.id)) return sharedKeys.get(contact.id)!;
    if (!myKeyPair || !contact.publicKey) return null;
    try {
      const peerPub = await importPublicKey(contact.publicKey);
      const shared  = await deriveSharedKey(myKeyPair.privateKey, peerPub);
      setSharedKeys(m => new Map(m).set(contact.id, shared));
      return shared;
    } catch { return null; }
  }, [myKeyPair, sharedKeys]);

  // ── WebRTC ─────────────────────────────────────────────────────────────────
  const rtc = useWebRTC({
    userId,
    displayName,
    onMessage: (msg) => {
      if (msg.type === "chat-message" && msg.from) {
        const senderId = String(msg.from);
        const key = sharedKeys.get(senderId);
        if (key) {
          void decryptMsg(key, String(msg["encryptedContent"] ?? ""), String(msg["iv"] ?? "")).then(text => {
            const newMsg: ChatMsg = { id: crypto.randomUUID(), senderId, text, createdAt: new Date() };
            setMessages(m => { const prev = m.get(senderId) ?? []; return new Map(m).set(senderId, [...prev, newMsg]); });
          });
        }
      }
    },
  });

  // ── Send message ───────────────────────────────────────────────────────────
  const handleSend = useCallback(async () => {
    if (!inputText.trim() || !activeContact) return;
    const text = inputText.trim();
    setInputText("");

    // Show locally immediately
    const localMsg: ChatMsg = { id: crypto.randomUUID(), senderId: userId, text, createdAt: new Date() };
    setMessages(m => { const prev = m.get(activeContact.id) ?? []; return new Map(m).set(activeContact.id, [...prev, localMsg]); });

    const key = await ensureSharedKey(activeContact);
    if (key) {
      const { ct, iv } = await encryptMsg(key, text);
      const roomId = `${[userId, activeContact.id].sort().join("--")}`;

      // Real-time delivery via Supabase Broadcast (or WS fallback)
      await rtc.sendChatMessage(activeContact.id, ct, iv, roomId);

      // Persist to Supabase when configured
      if (isSupabaseConfigured && supabase) {
        await supabase.from("malik_messages").insert({
          room_id: roomId, sender_id: userId, encrypted_content: ct, iv,
        });
      } else {
        // Persist to custom API
        void fetch(api(`/malik/rooms/${encodeURIComponent(roomId)}/messages`), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ senderId: userId, encryptedContent: ct, iv }),
        });
      }
    }
  }, [inputText, activeContact, userId, rtc, ensureSharedKey]);

  // ── Add contact ────────────────────────────────────────────────────────────
  const addContact = () => {
    if (!newContactId.trim() || !newContactName.trim()) return;
    const c: Contact = { id: newContactId.trim(), displayName: newContactName.trim() };
    const updated = [...contacts.filter(x => x.id !== c.id), c];
    setContacts(updated);
    saveContacts(updated);
    setNewContactId(""); setNewContactName(""); setShowAddContact(false);
    setActiveContact(c);
  };

  // ── Initiate call ──────────────────────────────────────────────────────────
  const handleCall = (type: "audio" | "video") => {
    if (!activeContact) return;
    if (type === "video" && !features.isVIP) { navigate("/vip"); return; }
    if (!rtc.wsReady) return;
    void rtc.startCall(activeContact.id, activeContact.displayName, type);
  };

  // ── Welcome screen ─────────────────────────────────────────────────────────
  if (showSetup) {
    const FEATURE_ROWS = [
      { feature: "Instant Messaging",      guest: true,     free: true,  vip: true  },
      { feature: "E2EE (AES-GCM-256)",     guest: true,     free: true,  vip: true  },
      { feature: "Audio calls (internet)", guest: "5 min",  free: true,  vip: true  },
      { feature: "International calling",  guest: false,    free: true,  vip: true  },
      { feature: "Chat history",           guest: false,    free: true,  vip: true  },
      { feature: "HD Video calls",         guest: false,    free: false, vip: true  },
    ];

    return (
      <div className="min-h-screen pb-20 bg-[#07070f] flex flex-col">
        <Header />
        <div className="flex-1 overflow-y-auto px-4 py-5">
          <motion.div initial={{ opacity:0, y:20 }} animate={{ opacity:1, y:0 }}
            className="max-w-sm mx-auto space-y-5">

            {/* Logo + title */}
            <div className="text-center pt-2">
              <div className="w-20 h-20 rounded-full bg-purple-500/15 border border-purple-500/20 flex items-center justify-center mx-auto mb-4">
                <MessageSquare className="w-10 h-10 text-purple-400"/>
              </div>
              <h1 className="text-2xl font-black text-white">Welcome to Malik</h1>
              <p className="text-white/40 text-sm mt-1.5">E2EE messaging & calling. No account required.</p>
              <div className="inline-flex items-center gap-1.5 text-white/20 text-xs mt-2.5 bg-white/4 px-3 py-1.5 rounded-full border border-white/8">
                <Lock className="w-3 h-3"/> End-to-End Encrypted
              </div>
            </div>

            {/* Feature chips */}
            <div className="grid grid-cols-2 gap-2">
              {[
                { icon: <Globe className="w-3.5 h-3.5"/>,         label: "International Calls", color: "text-emerald-400" },
                { icon: <Video className="w-3.5 h-3.5"/>,         label: "HD Video Calls",      color: "text-blue-400"    },
                { icon: <MessageSquare className="w-3.5 h-3.5"/>, label: "Instant Messaging",   color: "text-purple-400"  },
                { icon: <Shield className="w-3.5 h-3.5"/>,        label: "DTLS-SRTP E2EE",      color: "text-yellow-400"  },
              ].map(f => (
                <div key={f.label} className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-white/4 border border-white/6">
                  <span className={f.color}>{f.icon}</span>
                  <span className="text-white/55 text-[10px] font-medium leading-tight">{f.label}</span>
                </div>
              ))}
            </div>

            {/* ── Auth section ─────────────────────────────────────────── */}
            <AnimatePresence mode="wait">

              {/* Step: phone number + google + guest */}
              {phoneStep === "input" && (
                <motion.div key="auth-main" initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }}
                  className="space-y-3">

                  {/* Google */}
                  {isConfigured && (
                    <button onClick={() => void handleGoogleLogin()} disabled={authLoading === "google"}
                      className="w-full flex items-center justify-center gap-3 py-3.5 rounded-xl bg-white text-gray-900 font-bold text-sm hover:bg-white/90 active:scale-[.98] transition-all disabled:opacity-50">
                      <GoogleIcon/>
                      {authLoading === "google" ? "Signing in…" : "Continue with Google"}
                    </button>
                  )}

                  <div className="flex items-center gap-3">
                    <div className="flex-1 h-px bg-white/8"/>
                    <span className="text-white/25 text-[11px]">or sign in with phone</span>
                    <div className="flex-1 h-px bg-white/8"/>
                  </div>

                  {/* Phone row — searchable picker covering all 250 countries */}
                  <div className="flex gap-2">
                    <CountryCodePicker value={phoneCountry} onChange={setPhoneCountry} />
                    <input value={phoneNum} onChange={e => setPhoneNum(e.target.value.replace(/\D/g, ""))}
                      onKeyDown={e => e.key === "Enter" && void handleSendPhoneOtp()}
                      type="tel" inputMode="numeric" placeholder="Phone number"
                      className="flex-1 px-4 py-3 rounded-xl bg-white/6 border border-white/10 text-white placeholder:text-white/25 focus:outline-none focus:border-purple-500/50 text-sm"/>
                  </div>

                  <button onClick={() => void handleSendPhoneOtp()}
                    disabled={phoneNum.replace(/\D/g,"").length < 7 || authLoading === "phone"}
                    className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-sm transition-all disabled:opacity-40">
                    <Smartphone className="w-4 h-4"/>
                    {authLoading === "phone" ? "Sending code…" : "Send OTP via SMS"}
                  </button>

                  {/* Firebase recaptcha (invisible) */}
                  <div id={`rcv-${recaptchaId}`}/>

                  {phoneError && (
                    <p className="text-red-400 text-xs flex items-center gap-1.5 px-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0"/> {phoneError}
                    </p>
                  )}

                  <div className="flex items-center gap-3">
                    <div className="flex-1 h-px bg-white/8"/>
                    <span className="text-white/25 text-[11px]">or</span>
                    <div className="flex-1 h-px bg-white/8"/>
                  </div>

                  {/* Guest */}
                  <div className="space-y-2">
                    <input value={setupName} onChange={e => setSetupName(e.target.value)}
                      onKeyDown={e => e.key === "Enter" && setupName.trim() && setGuestName(setupName)}
                      placeholder="Display name to continue as guest…"
                      maxLength={32}
                      className="w-full px-4 py-3 rounded-xl bg-white/6 border border-white/10 text-white placeholder:text-white/25 focus:outline-none focus:border-white/25 text-sm"/>
                    <button onClick={() => setupName.trim() && setGuestName(setupName)} disabled={!setupName.trim()}
                      className="w-full py-3 rounded-xl bg-white/8 border border-white/10 text-white/55 font-bold text-sm disabled:opacity-30 hover:bg-white/12 transition-colors">
                      Continue as Guest
                    </button>
                  </div>
                </motion.div>
              )}

              {/* Step: OTP verification */}
              {phoneStep === "otp" && (
                <motion.div key="phone-otp" initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }}
                  className="space-y-4">
                  <div className="text-center">
                    <div className="w-12 h-12 rounded-full bg-purple-500/15 border border-purple-500/20 flex items-center justify-center mx-auto mb-3">
                      <Smartphone className="w-6 h-6 text-purple-400"/>
                    </div>
                    <p className="text-white font-bold">Enter verification code</p>
                    <p className="text-white/40 text-sm mt-1">
                      Sent to {isoToFlag(phoneCountry.iso2)} {phoneCountry.dial} {phoneNum}
                    </p>
                  </div>

                  {/* 6-digit OTP boxes */}
                  <div className="flex gap-2 justify-center">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <input key={i}
                        ref={el => { otpInputRefs.current[i] = el; }}
                        type="text" inputMode="numeric" maxLength={1}
                        value={phoneOtp[i] ?? ""}
                        onChange={e => {
                          const d = e.target.value.replace(/\D/g, "").slice(-1);
                          const arr = phoneOtp.split(""); arr[i] = d;
                          const next = arr.join("").slice(0, 6);
                          setPhoneOtp(next);
                          if (d && i < 5) otpInputRefs.current[i + 1]?.focus();
                        }}
                        onKeyDown={e => { if (e.key === "Backspace" && !phoneOtp[i] && i > 0) otpInputRefs.current[i - 1]?.focus(); }}
                        onPaste={i === 0 ? e => {
                          const p = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
                          if (p) { setPhoneOtp(p); otpInputRefs.current[Math.min(p.length, 5)]?.focus(); }
                          e.preventDefault();
                        } : undefined}
                        className="w-11 h-14 text-center text-xl font-bold rounded-xl border-2 bg-white/5 text-white focus:outline-none transition-all"
                        style={{ borderColor: phoneOtp[i] ? "#a855f7" : "rgba(255,255,255,0.1)", boxShadow: phoneOtp[i] ? "0 0 12px rgba(168,85,247,0.25)" : "none" }}/>
                    ))}
                  </div>

                  <button onClick={() => void handleVerifyPhoneOtp()}
                    disabled={phoneOtp.length < 6 || authLoading === "phone-verify"}
                    className="w-full py-3.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-sm disabled:opacity-40 transition-all">
                    {authLoading === "phone-verify" ? "Verifying…" : "Verify Code"}
                  </button>

                  {phoneError && (
                    <p className="text-red-400 text-xs text-center flex items-center justify-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5"/> {phoneError}
                    </p>
                  )}

                  <div className="flex items-center justify-between">
                    <button onClick={() => { setPhoneStep("input"); setPhoneOtp(""); setPhoneError(null); }}
                      className="text-white/30 text-xs flex items-center gap-1 hover:text-white/50 transition-colors">
                      <ArrowLeft className="w-3 h-3"/> Change number
                    </button>
                    <button onClick={() => void handleResendOtp()} disabled={otpCountdown > 0}
                      className="text-purple-400/70 text-xs disabled:opacity-40 hover:text-purple-300 transition-colors">
                      {otpCountdown > 0 ? `Resend in ${otpCountdown}s` : "Resend code"}
                    </button>
                  </div>
                </motion.div>
              )}

              {/* Step: pick a display name (after phone verify) */}
              {phoneStep === "name" && (
                <motion.div key="phone-name" initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }}
                  className="space-y-4">
                  <div className="text-center">
                    <CheckCircle className="w-12 h-12 text-emerald-400 mx-auto mb-3"/>
                    <p className="text-white font-bold text-lg">Phone verified! 🎉</p>
                    <p className="text-white/40 text-sm mt-1">Now choose a display name</p>
                  </div>
                  <input value={setupName} onChange={e => setSetupName(e.target.value)}
                    onKeyDown={e => e.key === "Enter" && setupName.trim() && setGuestName(setupName)}
                    placeholder="Your display name"
                    autoFocus maxLength={32}
                    className="w-full px-4 py-3.5 rounded-xl bg-white/6 border border-white/10 text-white placeholder:text-white/25 focus:outline-none focus:border-emerald-500/50 text-sm"/>
                  <button onClick={() => setupName.trim() && setGuestName(setupName)} disabled={!setupName.trim()}
                    className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm disabled:opacity-30 transition-all">
                    Start Messaging →
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Feature comparison table */}
            <div className="rounded-2xl border border-white/8 bg-white/2 overflow-hidden">
              <div className="px-4 pt-3 pb-1.5">
                <p className="text-white/25 text-[10px] font-bold tracking-widest uppercase">What you unlock</p>
              </div>
              <div className="px-3 pb-2">
                {/* Header */}
                <div className="flex items-center gap-2 px-1 pb-2">
                  <div className="flex-1"/>
                  {(["Guest", "Free", "VIP"] as const).map(t => (
                    <div key={t} className={cn("w-10 text-center text-[9px] font-bold uppercase",
                      t === "VIP" ? "text-yellow-400/70" : t === "Free" ? "text-purple-400/70" : "text-white/30")}>
                      {t}
                    </div>
                  ))}
                </div>
                {FEATURE_ROWS.map((row, i) => (
                  <div key={row.feature} className={cn("flex items-center gap-2 py-2 px-1", i > 0 && "border-t border-white/5")}>
                    <p className="flex-1 text-white/50 text-[11px]">{row.feature}</p>
                    {(["guest","free","vip"] as const).map(tier => {
                      const val = row[tier as keyof typeof row];
                      return (
                        <div key={tier} className="w-10 flex justify-center">
                          {typeof val === "string"
                            ? <span className="text-yellow-400/60 text-[9px] font-medium">{val}</span>
                            : val
                              ? <CheckCircle className="w-3.5 h-3.5 text-emerald-400"/>
                              : <XCircle    className="w-3.5 h-3.5 text-white/15"/>
                          }
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            <p className="text-white/12 text-[10px] text-center pb-2">
              Your ID: {userId.slice(0, 16)}… — share with contacts to connect
            </p>
          </motion.div>
        </div>
        <BottomNav />
      </div>
    );
  }

  // ── Contact search + guest block state ────────────────────────────────────
  const [contactSearch,       setContactSearch]       = useState("");
  const [guestBlockedContact, setGuestBlockedContact] = useState<Contact | null>(null);

  function handleContactClick(c: Contact) {
    if (isGuest) { setGuestBlockedContact(c); return; }
    setActiveContact(c);
    void ensureSharedKey(c);
  }

  const filteredContacts = contactSearch.trim()
    ? contacts.filter(c =>
        c.displayName.toLowerCase().includes(contactSearch.toLowerCase()) ||
        c.id.toLowerCase().includes(contactSearch.toLowerCase())
      )
    : contacts;

  const activeMessages = activeContact ? (messages.get(activeContact.id) ?? []) : [];

  return (
    <div className="min-h-screen pb-20 bg-[#07070f] flex flex-col">
      <Header />

      {/* Incoming call */}
      <AnimatePresence>
        {rtc.incomingCall && (
          <IncomingCallOverlay caller={rtc.incomingCall.fromName} callType={rtc.incomingCall.callType}
            onAccept={() => void rtc.acceptCall()} onReject={rtc.rejectCall} />
        )}
      </AnimatePresence>

      {/* Guest gating modal — shown when guest taps a contact */}
      <AnimatePresence>
        {guestBlockedContact && (
          <motion.div initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }}
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 pb-24 px-4"
            onClick={() => setGuestBlockedContact(null)}>
            <motion.div initial={{ y:50, opacity:0 }} animate={{ y:0, opacity:1 }} exit={{ y:50, opacity:0 }}
              transition={{ type:"spring", damping:25, stiffness:300 }}
              onClick={e => e.stopPropagation()}
              className="w-full max-w-sm bg-[#0f0f18] rounded-3xl p-6 border border-white/10 shadow-2xl space-y-4">
              <div className="text-center">
                <div className="w-16 h-16 rounded-full mx-auto mb-3 flex items-center justify-center text-2xl font-bold text-white"
                  style={{ background: avatarColor(guestBlockedContact.displayName) }}>
                  {guestBlockedContact.displayName[0]?.toUpperCase()}
                </div>
                <p className="text-white font-bold text-lg">Sign in to message</p>
                <p className="text-white/40 text-sm mt-1">
                  Create a free account to chat with{" "}
                  <span className="text-white/70 font-medium">{guestBlockedContact.displayName}</span>
                </p>
              </div>
              <div className="space-y-2.5">
                <button onClick={() => { setGuestBlockedContact(null); navigate("/login"); }}
                  className="w-full py-3.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-sm transition-colors flex items-center justify-center gap-2">
                  <LogIn className="w-4 h-4"/> Sign In / Create Account
                </button>
                <button onClick={() => setGuestBlockedContact(null)}
                  className="w-full py-2.5 rounded-xl bg-white/6 text-white/40 text-sm hover:bg-white/10 transition-colors">
                  Continue as Guest
                </button>
              </div>
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/3 border border-white/6">
                <Lock className="w-3 h-3 text-white/20 shrink-0"/>
                <p className="text-white/20 text-[10px]">Free accounts get E2EE messaging + unlimited audio calls worldwide</p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Active call */}
      <AnimatePresence>
        {(rtc.callState === "calling" || rtc.callState === "ringing" || rtc.callState === "connected") && (
          <ActiveCallView peerName={rtc.peerName} callType={rtc.callType} callState={rtc.callState}
            callSeconds={rtc.callSeconds} localStream={rtc.localStream} remoteStream={rtc.remoteStream}
            isMuted={rtc.isMuted} isCameraOff={rtc.isCameraOff}
            onToggleMute={rtc.toggleMute} onToggleCamera={rtc.toggleCamera} onHangUp={rtc.hangUp} />
        )}
      </AnimatePresence>

      <div className="flex flex-1 overflow-hidden" style={{ height: "calc(100vh - 56px - 56px)" }}>

        {/* ── Contact list ──────────────────────────────────────────────── */}
        <div className={cn("flex flex-col w-full md:w-72 border-r border-white/8", activeContact && "hidden md:flex")}>

          {/* Header bar */}
          <div className="px-4 py-4 border-b border-white/8">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h1 className="text-white font-bold text-lg flex items-center gap-2">
                  <MessageSquare className="w-5 h-5 text-purple-400"/> Malik
                  {subStatus.isVIP && <Crown className="w-4 h-4 text-yellow-400"/>}
                  {isSupabaseConfigured && !isGuest && (
                    <span className="text-[9px] bg-emerald-500/15 border border-emerald-500/20 text-emerald-400 px-1.5 py-0.5 rounded-full">Secured</span>
                  )}
                </h1>
                <div className="flex items-center gap-1.5 text-[10px] mt-0.5">
                  {rtc.wsReady
                    ? <><Wifi className="w-3 h-3 text-emerald-400"/><span className="text-emerald-400">{isSupabaseConfigured ? "Supabase" : "Connected"}</span></>
                    : <><WifiOff className="w-3 h-3 text-white/25"/><span className="text-white/25">Connecting…</span></>
                  }
                </div>
              </div>
              <button onClick={() => setShowAddContact(v => !v)}
                className="w-8 h-8 rounded-full bg-white/6 hover:bg-white/10 flex items-center justify-center transition-colors">
                <Plus className="w-4 h-4 text-white/50"/>
              </button>
            </div>

            {/* Identity card */}
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/4 border border-white/6">
              <Lock className="w-3 h-3 text-white/25 flex-shrink-0"/>
              <div className="flex-1 min-w-0">
                <p className="text-white/60 text-xs font-medium">{displayName}</p>
                <p className="text-white/20 text-[9px] truncate">ID: {userId.slice(0,16)}…</p>
              </div>
              {isConfigured && isGuest && (
                <button onClick={() => navigate("/auth")} className="text-purple-400 text-[9px] flex items-center gap-0.5 flex-shrink-0">
                  <LogIn className="w-3 h-3"/> Sign In
                </button>
              )}
            </div>
          </div>

          {/* Contact search bar */}
          <div className="px-3 pb-2.5 border-b border-white/6">
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/5 border border-white/8 focus-within:border-purple-500/30 transition-colors">
              <Search className="w-3.5 h-3.5 text-white/25 shrink-0"/>
              <input value={contactSearch} onChange={e => setContactSearch(e.target.value)}
                placeholder="Search contacts or User ID…"
                className="flex-1 bg-transparent text-white text-xs placeholder:text-white/25 focus:outline-none"/>
              {contactSearch && (
                <button onClick={() => setContactSearch("")} className="text-white/25 hover:text-white/50 text-xs transition-colors">✕</button>
              )}
            </div>
          </div>

          {/* Add contact form */}
          <AnimatePresence>
            {showAddContact && (
              <motion.div initial={{ height:0, opacity:0 }} animate={{ height:"auto", opacity:1 }} exit={{ height:0, opacity:0 }}
                className="overflow-hidden border-b border-white/8">
                <div className="p-4 space-y-2">
                  <p className="text-white/40 text-xs font-semibold">Add Contact</p>
                  <input value={newContactId} onChange={e => setNewContactId(e.target.value)}
                    placeholder="Their User ID"
                    className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-white text-xs placeholder:text-white/20 focus:outline-none focus:border-purple-500/40"/>
                  <input value={newContactName} onChange={e => setNewContactName(e.target.value)}
                    placeholder="Display name"
                    className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-white text-xs placeholder:text-white/20 focus:outline-none focus:border-purple-500/40"/>
                  <div className="flex gap-2">
                    <button onClick={() => setShowAddContact(false)} className="flex-1 py-2 rounded-lg bg-white/5 text-white/40 text-xs">Cancel</button>
                    <button onClick={addContact} className="flex-1 py-2 rounded-lg bg-purple-600 text-white text-xs font-semibold">Add</button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Contacts — WhatsApp-style */}
          <div className="flex-1 overflow-y-auto">
            {contacts.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full gap-3 px-6 text-center">
                <div className="w-16 h-16 rounded-full bg-white/4 flex items-center justify-center">
                  <MessageSquare className="w-8 h-8 text-white/15"/>
                </div>
                <p className="text-white/30 text-sm font-medium">No contacts yet</p>
                <p className="text-white/15 text-xs leading-relaxed">
                  Tap <span className="text-purple-400">+</span> and share your User ID<br/>with friends to start chatting
                </p>
              </div>
            ) : filteredContacts.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full gap-2 text-white/20 px-6 text-center">
                <Search className="w-6 h-6"/>
                <p className="text-sm">No contacts match "{contactSearch}"</p>
              </div>
            ) : filteredContacts.map(c => {
              const msgs    = messages.get(c.id) ?? [];
              const lastMsg = msgs.at(-1);
              const isMineLastMsg = lastMsg?.senderId === userId;
              return (
                <button key={c.id} onClick={() => handleContactClick(c)}
                  className={cn(
                    "w-full flex items-center gap-3 px-4 py-3.5 text-left hover:bg-white/4 transition-colors border-b border-white/[0.04]",
                    activeContact?.id === c.id && "bg-white/6",
                  )}>
                  {/* Avatar with online indicator */}
                  <div className="relative flex-shrink-0">
                    <div className="w-12 h-12 rounded-full flex items-center justify-center text-white font-bold text-lg"
                      style={{ background: avatarColor(c.displayName) }}>
                      {c.displayName[0]?.toUpperCase()}
                    </div>
                    {rtc.wsReady && (
                      <div className="absolute bottom-0.5 right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#07070f]"/>
                    )}
                  </div>
                  {/* Name + last message + time */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-white font-semibold text-sm truncate">{c.displayName}</p>
                      {lastMsg && (
                        <p className="text-white/30 text-[10px] flex-shrink-0">{fmtMsgTime(lastMsg.createdAt)}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 mt-0.5">
                      {isMineLastMsg && <Check className="w-3 h-3 text-purple-400/60 flex-shrink-0"/>}
                      <p className="text-white/35 text-xs truncate flex-1">
                        {lastMsg
                          ? lastMsg.text
                          : isGuest
                            ? "Sign in to message"
                            : "Tap to start chatting"
                        }
                      </p>
                      {isGuest && <Lock className="w-2.5 h-2.5 text-white/15 flex-shrink-0"/>}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* VIP upsell */}
          {!subStatus.isVIP && (
            <button onClick={() => navigate("/vip")}
              className="m-3 flex items-center gap-2 px-3 py-2.5 rounded-xl bg-yellow-500/8 border border-yellow-500/15 hover:border-yellow-500/30 transition-colors">
              <Crown className="w-4 h-4 text-yellow-400 flex-shrink-0"/>
              <div className="flex-1 text-left">
                <p className="text-yellow-300/80 text-xs font-semibold">Upgrade to VIP</p>
                <p className="text-white/25 text-[10px]">Unlimited HD calls · from $8.75/mo</p>
              </div>
            </button>
          )}
        </div>

        {/* ── Chat window ───────────────────────────────────────────────── */}
        <div className={cn("flex flex-col flex-1", !activeContact && "hidden md:flex")}>
          {activeContact ? (
            <>
              {/* Chat header — WhatsApp-style */}
              <div className="flex items-center gap-3 px-4 py-3 border-b border-white/8 flex-shrink-0">
                <button onClick={() => setActiveContact(null)} className="md:hidden w-8 h-8 flex items-center justify-center -ml-1">
                  <ArrowLeft className="w-5 h-5 text-white/50"/>
                </button>
                <div className="relative flex-shrink-0">
                  <div className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold"
                    style={{ background: avatarColor(activeContact.displayName) }}>
                    {activeContact.displayName[0]?.toUpperCase()}
                  </div>
                  {rtc.wsReady && (
                    <div className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#07070f]"/>
                  )}
                </div>
                <div className="flex-1">
                  <p className="text-white font-semibold text-sm">{activeContact.displayName}</p>
                  <p className={cn("text-[10px] flex items-center gap-1", rtc.wsReady ? "text-emerald-400/70" : "text-white/25")}>
                    {rtc.wsReady
                      ? <><span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block"/>online</>
                      : <><Lock className="w-2.5 h-2.5"/> E2EE · AES-GCM-256</>
                    }
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={() => handleCall("audio")} disabled={!rtc.wsReady}
                    className="w-8 h-8 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 flex items-center justify-center transition-colors disabled:opacity-30"
                    title={`${features.isVIP ? "Unlimited" : `${features.callMinutesPerDay} min/day`} audio call`}>
                    <Phone className="w-4 h-4 text-emerald-400"/>
                  </button>
                  <button onClick={() => handleCall("video")} disabled={!rtc.wsReady}
                    className={cn("w-8 h-8 rounded-full flex items-center justify-center transition-colors disabled:opacity-30",
                      features.isVIP ? "bg-blue-500/15 hover:bg-blue-500/25" : "bg-yellow-500/10 hover:bg-yellow-500/20")}
                    title={features.isVIP ? "HD Video call" : "VIP required for video"}>
                    {features.isVIP ? <Video className="w-4 h-4 text-blue-400"/> : <Crown className="w-3.5 h-3.5 text-yellow-400"/>}
                  </button>
                </div>
              </div>

              {/* Messages — WhatsApp-style bubbles */}
              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-1">
                {activeMessages.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-full gap-3 text-white/15 text-center">
                    <div className="w-14 h-14 rounded-full bg-white/4 flex items-center justify-center">
                      <Lock className="w-7 h-7"/>
                    </div>
                    <div>
                      <p className="text-sm font-medium text-white/20">End-to-end encrypted</p>
                      <p className="text-xs text-white/10 mt-1">Say hi to {activeContact.displayName} 👋</p>
                    </div>
                  </div>
                ) : activeMessages.map((m, i) => {
                  const isMine = m.senderId === userId;
                  const prevMsg = activeMessages[i - 1];
                  const showAvatar = !isMine && (prevMsg?.senderId !== m.senderId);
                  return (
                    <div key={m.id} className={cn("flex items-end gap-2", isMine ? "justify-end" : "justify-start", i > 0 && "mt-0.5")}>
                      {/* Received: show colored initial dot */}
                      {!isMine && (
                        <div className={cn("w-6 h-6 rounded-full flex items-center justify-center text-white text-[9px] font-bold flex-shrink-0",
                          !showAvatar && "opacity-0")}
                          style={{ background: avatarColor(activeContact.displayName) }}>
                          {activeContact.displayName[0]?.toUpperCase()}
                        </div>
                      )}
                      <div className={cn(
                        "max-w-[75%] px-3.5 py-2 rounded-2xl text-sm shadow-sm",
                        isMine
                          ? "bg-purple-600 text-white rounded-br-[4px]"
                          : "bg-white/8 text-white/85 rounded-bl-[4px] border border-white/6",
                      )}>
                        <p className="leading-relaxed break-words">{m.text}</p>
                        <div className={cn("flex items-center justify-end gap-1 mt-0.5",
                          isMine ? "text-purple-200/50" : "text-white/20")}>
                          <span className="text-[9px]">
                            {m.createdAt.toLocaleTimeString([], { hour:"2-digit", minute:"2-digit" })}
                          </span>
                          {isMine && (
                            rtc.wsReady
                              ? <span className="text-[10px] tracking-tighter text-purple-200/60" title="Delivered">✓✓</span>
                              : <Check className="w-2.5 h-2.5 text-purple-200/40"/>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div ref={msgEndRef}/>
              </div>

              {/* Free tier notice */}
              {!features.isVIP && (
                <div className="mx-4 mb-2 flex items-center gap-2 px-3 py-2 rounded-xl bg-yellow-500/6 border border-yellow-500/12">
                  <AlertCircle className="w-3.5 h-3.5 text-yellow-400 flex-shrink-0"/>
                  <p className="text-yellow-300/60 text-[10px] flex-1">Free: {features.callMinutesPerDay} min/day audio · Video calls require VIP.</p>
                  <button onClick={() => navigate("/vip")} className="text-yellow-400 text-[10px] font-bold flex items-center gap-0.5">
                    Upgrade <ChevronRight className="w-3 h-3"/>
                  </button>
                </div>
              )}

              {/* Input */}
              <div className="px-4 pb-4 pt-2 flex-shrink-0">
                <div className="flex items-center gap-2 bg-white/5 border border-white/10 rounded-2xl px-4 pr-2 py-1.5 focus-within:border-purple-500/40 transition-colors">
                  <input value={inputText} onChange={e => setInputText(e.target.value)}
                    onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void handleSend(); } }}
                    placeholder={`Message ${activeContact.displayName}…`}
                    className="flex-1 bg-transparent text-white text-sm placeholder:text-white/20 focus:outline-none py-1.5"/>
                  <button onClick={() => void handleSend()} disabled={!inputText.trim()}
                    className="w-8 h-8 rounded-full bg-purple-600 disabled:bg-white/6 flex items-center justify-center transition-colors disabled:opacity-40">
                    <Send className="w-3.5 h-3.5 text-white"/>
                  </button>
                </div>
                <p className="text-white/15 text-[9px] text-center mt-1.5 flex items-center justify-center gap-1">
                  <Lock className="w-2.5 h-2.5"/>
                  {isSupabaseConfigured ? "Encrypted · Stored in Supabase (ciphertext only)" : "Encrypted on-device · Server stores ciphertext only"}
                </p>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center gap-4 text-white/20 text-center px-8">
              <MessageSquare className="w-12 h-12"/>
              <div>
                <p className="text-lg font-semibold text-white/30">Select a conversation</p>
                <p className="text-sm mt-1">Choose a contact from the list, or add one with +</p>
              </div>
            </div>
          )}
        </div>
      </div>
      <BottomNav />
    </div>
  );
}

export default function MalikPage() {
  return (
    <VIPGate module="chat" title="Malik Chat">
      <MalikContent />
    </VIPGate>
  );
}
