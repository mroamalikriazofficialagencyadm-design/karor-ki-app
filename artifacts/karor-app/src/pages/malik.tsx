/**
 * Malik — In-App Messaging & Video/Audio Calling
 *
 * Features:
 *   • Real-time 1:1 chat with E2EE (ECDH key exchange + AES-GCM)
 *   • Audio and HD video calls via WebRTC (DTLS-SRTP encrypted)
 *   • Signaling via our own WebSocket server (/api/malik/ws)
 *   • VIP feature gating (free: 5 min/day audio calls; VIP: unlimited HD video)
 *   • Guest identity via localStorage UUID (no account required)
 *
 * Privacy model:
 *   • Server stores only ciphertext + IV — cannot read messages
 *   • WebRTC media is peer-to-peer + DTLS-SRTP encrypted
 *   • No message content ever leaves the device in plaintext
 */
import { useState, useRef, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  MessageSquare, Phone, Video, PhoneOff, Mic, MicOff,
  Camera, CameraOff, Send, Lock, Crown, ArrowLeft,
  UserCircle, Plus, Search, Wifi, WifiOff, AlertCircle,
  ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useSubscription } from "@/context/SubscriptionContext";
import { useWebRTC } from "@/hooks/useWebRTC";
import { Header } from "@/components/layout/Header";
import { BottomNav } from "@/components/layout/BottomNav";
import { useLocation } from "wouter";

const BASE = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
const api  = (p: string) => `${BASE}/api${p}`;

// ── E2EE helpers (Web Crypto API) ─────────────────────────────────────────────

async function generateKeyPair(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveKey"]);
}

async function exportPublicKey(key: CryptoKey): Promise<string> {
  const jwk = await crypto.subtle.exportKey("jwk", key);
  return JSON.stringify(jwk);
}

async function importPublicKey(jwkStr: string): Promise<CryptoKey> {
  const jwk = JSON.parse(jwkStr) as JsonWebKey;
  return crypto.subtle.importKey("jwk", jwk, { name: "ECDH", namedCurve: "P-256" }, true, []);
}

async function deriveSharedKey(privateKey: CryptoKey, publicKey: CryptoKey): Promise<CryptoKey> {
  return crypto.subtle.deriveKey(
    { name: "ECDH", public: publicKey },
    privateKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function encryptMessage(key: CryptoKey, plaintext: string): Promise<{ ciphertext: string; iv: string }> {
  const iv  = crypto.getRandomValues(new Uint8Array(12));
  const enc = new TextEncoder();
  const buf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(plaintext));
  return {
    ciphertext: btoa(String.fromCharCode(...new Uint8Array(buf))),
    iv:         btoa(String.fromCharCode(...iv)),
  };
}

async function decryptMessage(key: CryptoKey, ciphertext: string, ivBase64: string): Promise<string> {
  const buf = Uint8Array.from(atob(ciphertext), c => c.charCodeAt(0));
  const iv  = Uint8Array.from(atob(ivBase64),   c => c.charCodeAt(0));
  const dec = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, buf);
  return new TextDecoder().decode(dec);
}

// ── Types ─────────────────────────────────────────────────────────────────────

interface Contact {
  id:          string;
  displayName: string;
  publicKey?:  string;
}

interface ChatMessage {
  id:          string;
  senderId:    string;
  text:        string;
  createdAt:   Date;
  pending?:    boolean;
}

// ── Local storage helpers ─────────────────────────────────────────────────────

const CONTACTS_KEY = "malik_contacts";
const KEYPAIR_KEY  = "malik_keypair_jwk";

function loadContacts(): Contact[] {
  try { return JSON.parse(localStorage.getItem(CONTACTS_KEY) ?? "[]") as Contact[]; } catch { return []; }
}
function saveContacts(c: Contact[]) { localStorage.setItem(CONTACTS_KEY, JSON.stringify(c)); }

// ── Call Timer display ────────────────────────────────────────────────────────

function fmtTime(s: number) {
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${m}:${sec.toString().padStart(2, "0")}`;
}

// ── Components ────────────────────────────────────────────────────────────────

/** Overlay shown when there's an incoming call */
function IncomingCallOverlay({
  caller,
  onAccept,
  onReject,
  callType,
}: {
  caller: string;
  onAccept: () => void;
  onReject: () => void;
  callType: "audio" | "video";
}) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 backdrop-blur-xl"
    >
      <motion.div
        initial={{ scale: 0.8, y: 40 }}
        animate={{ scale: 1, y: 0 }}
        className="flex flex-col items-center gap-6 p-8"
      >
        <div className="w-24 h-24 rounded-full bg-white/10 border-4 border-white/20 flex items-center justify-center">
          <UserCircle className="w-16 h-16 text-white/60" />
        </div>
        <div className="text-center">
          <p className="text-white font-bold text-2xl">{caller}</p>
          <p className="text-white/50 text-sm mt-1 flex items-center gap-1.5 justify-center">
            {callType === "video" ? <Video className="w-3.5 h-3.5" /> : <Phone className="w-3.5 h-3.5" />}
            Incoming {callType} call…
          </p>
          <p className="text-white/25 text-xs mt-2 flex items-center gap-1 justify-center">
            <Lock className="w-3 h-3" /> End-to-End Encrypted
          </p>
        </div>
        <div className="flex items-center gap-8">
          <button
            onClick={onReject}
            className="w-16 h-16 rounded-full bg-red-500 flex items-center justify-center shadow-lg hover:bg-red-400 transition-colors"
          >
            <PhoneOff className="w-7 h-7 text-white" />
          </button>
          <button
            onClick={onAccept}
            className="w-16 h-16 rounded-full bg-emerald-500 flex items-center justify-center shadow-lg hover:bg-emerald-400 transition-colors"
          >
            {callType === "video" ? <Video className="w-7 h-7 text-white" /> : <Phone className="w-7 h-7 text-white" />}
          </button>
        </div>
        <p className="text-white/20 text-xs">Swipe to dismiss</p>
      </motion.div>
    </motion.div>
  );
}

/** Full-screen active call view */
function ActiveCallView({
  peerName,
  callType,
  callState,
  callSeconds,
  localStream,
  remoteStream,
  isMuted,
  isCameraOff,
  onToggleMute,
  onToggleCamera,
  onHangUp,
}: {
  peerName:      string;
  callType:      "audio" | "video";
  callState:     string;
  callSeconds:   number;
  localStream:   MediaStream | null;
  remoteStream:  MediaStream | null;
  isMuted:       boolean;
  isCameraOff:   boolean;
  onToggleMute:  () => void;
  onToggleCamera:() => void;
  onHangUp:      () => void;
}) {
  const localVideoRef  = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject  = localStream;
    }
  }, [localStream]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[55] bg-black flex flex-col"
    >
      {/* Remote video */}
      {callType === "video" && remoteStream ? (
        <video ref={remoteVideoRef} autoPlay playsInline className="absolute inset-0 w-full h-full object-cover" />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0a0a12]">
          <div className="flex flex-col items-center gap-4 text-center">
            <div className="w-24 h-24 rounded-full bg-white/8 flex items-center justify-center">
              <UserCircle className="w-16 h-16 text-white/30" />
            </div>
            <p className="text-white font-bold text-2xl">{peerName}</p>
            <p className="text-white/40 text-sm">
              {callState === "calling" ? "Calling…" : callState === "connected" ? fmtTime(callSeconds) : "Connecting…"}
            </p>
          </div>
        </div>
      )}

      {/* Local video pip */}
      {callType === "video" && localStream && !isCameraOff && (
        <div className="absolute bottom-28 right-4 w-28 h-40 rounded-xl overflow-hidden border-2 border-white/20 shadow-xl">
          <video ref={localVideoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
        </div>
      )}

      {/* Call info overlay */}
      <div className="absolute top-0 left-0 right-0 p-6 bg-gradient-to-b from-black/60 to-transparent">
        <p className="text-white font-bold text-lg text-center">{peerName}</p>
        <p className="text-white/50 text-sm text-center">
          {callState === "connected" ? fmtTime(callSeconds) : "Connecting…"}
        </p>
        <p className="text-white/25 text-xs text-center flex items-center justify-center gap-1 mt-1">
          <Lock className="w-3 h-3" /> DTLS-SRTP Encrypted
        </p>
      </div>

      {/* Call controls */}
      <div className="absolute bottom-0 left-0 right-0 p-8 bg-gradient-to-t from-black/80 to-transparent">
        <div className="flex items-center justify-center gap-6">
          <button
            onClick={onToggleMute}
            className={cn(
              "w-14 h-14 rounded-full flex items-center justify-center transition-colors",
              isMuted ? "bg-red-500/80" : "bg-white/15 hover:bg-white/25",
            )}
          >
            {isMuted ? <MicOff className="w-6 h-6 text-white" /> : <Mic className="w-6 h-6 text-white" />}
          </button>

          <button
            onClick={onHangUp}
            className="w-16 h-16 rounded-full bg-red-500 flex items-center justify-center hover:bg-red-400 transition-colors"
          >
            <PhoneOff className="w-7 h-7 text-white" />
          </button>

          {callType === "video" && (
            <button
              onClick={onToggleCamera}
              className={cn(
                "w-14 h-14 rounded-full flex items-center justify-center transition-colors",
                isCameraOff ? "bg-red-500/80" : "bg-white/15 hover:bg-white/25",
              )}
            >
              {isCameraOff ? <CameraOff className="w-6 h-6 text-white" /> : <Camera className="w-6 h-6 text-white" />}
            </button>
          )}
        </div>
      </div>
    </motion.div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function MalikPage() {
  const { userId, displayName, setDisplayName, features, subStatus } = useSubscription();
  const [, navigate] = useLocation();

  // Guest setup
  const [setupName, setSetupName] = useState("");
  const showSetup = !displayName;

  // Contact / chat state
  const [contacts,       setContacts]       = useState<Contact[]>(loadContacts);
  const [activeContact,  setActiveContact]  = useState<Contact | null>(null);
  const [messages,       setMessages]       = useState<Map<string, ChatMessage[]>>(new Map());
  const [inputText,      setInputText]      = useState("");
  const [newContactId,   setNewContactId]   = useState("");
  const [newContactName, setNewContactName] = useState("");
  const [showAddContact, setShowAddContact] = useState(false);
  const [sharedKeys,     setSharedKeys]     = useState<Map<string, CryptoKey>>(new Map());
  const [myKeyPair,      setMyKeyPair]      = useState<CryptoKeyPair | null>(null);
  const [myPublicKeyStr, setMyPublicKeyStr] = useState("");

  const msgEndRef = useRef<HTMLDivElement>(null);

  // ── Generate/restore E2EE key pair ──────────────────────────────────────
  useEffect(() => {
    if (!displayName) return;
    const stored = localStorage.getItem(KEYPAIR_KEY);
    if (stored) {
      // Re-import stored key pair
      const { privateJwk, publicJwk } = JSON.parse(stored) as { privateJwk: JsonWebKey; publicJwk: JsonWebKey };
      Promise.all([
        crypto.subtle.importKey("jwk", privateJwk, { name: "ECDH", namedCurve: "P-256" }, true, ["deriveKey"]),
        crypto.subtle.importKey("jwk", publicJwk,  { name: "ECDH", namedCurve: "P-256" }, true, []),
      ]).then(([privateKey, publicKey]) => {
        setMyKeyPair({ privateKey, publicKey });
        void exportPublicKey(publicKey).then(setMyPublicKeyStr);
      });
    } else {
      void generateKeyPair().then(async kp => {
        const priv = await crypto.subtle.exportKey("jwk", kp.privateKey);
        const pub  = await crypto.subtle.exportKey("jwk", kp.publicKey);
        localStorage.setItem(KEYPAIR_KEY, JSON.stringify({ privateJwk: priv, publicJwk: pub }));
        setMyKeyPair(kp);
        setMyPublicKeyStr(await exportPublicKey(kp.publicKey));
      });
    }
  }, [displayName]);

  // ── Derive shared key when contact selected ──────────────────────────────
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

  // ── WebRTC / WS ──────────────────────────────────────────────────────────
  const rtc = useWebRTC({
    userId,
    displayName,
    onMessage: (msg) => {
      // Real-time chat message delivery via WS
      if (msg.type === "chat-message" && msg.from) {
        const senderId = String(msg.from);
        const enc      = String(msg["encryptedContent"] ?? "");
        const iv       = String(msg["iv"] ?? "");
        const key      = sharedKeys.get(senderId);
        if (key && enc && iv) {
          void decryptMessage(key, enc, iv).then(text => {
            const newMsg: ChatMessage = { id: crypto.randomUUID(), senderId, text, createdAt: new Date() };
            setMessages(m => {
              const prev = m.get(senderId) ?? [];
              return new Map(m).set(senderId, [...prev, newMsg]);
            });
          });
        }
      }
    },
  });

  // Auto-scroll messages
  useEffect(() => { msgEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, activeContact]);

  // ── Send message ─────────────────────────────────────────────────────────
  const handleSend = useCallback(async () => {
    if (!inputText.trim() || !activeContact) return;
    const text = inputText.trim();
    setInputText("");

    const key = await ensureSharedKey(activeContact);
    if (key) {
      const { ciphertext, iv } = await encryptMessage(key, text);
      // Deliver via WS for real-time
      rtc.sendChatMessage(activeContact.id, ciphertext, iv, `${userId}-${activeContact.id}`);
      // Store in API (ciphertext only)
      void fetch(api(`/malik/rooms/${encodeURIComponent(`${userId}-${activeContact.id}`)}/messages`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ senderId: userId, encryptedContent: ciphertext, iv }),
      });
    }

    // Show locally in plaintext (it's our own message)
    const myMsg: ChatMessage = { id: crypto.randomUUID(), senderId: userId, text, createdAt: new Date() };
    setMessages(m => {
      const prev = m.get(activeContact.id) ?? [];
      return new Map(m).set(activeContact.id, [...prev, myMsg]);
    });
  }, [inputText, activeContact, userId, rtc, ensureSharedKey]);

  // ── Add contact ──────────────────────────────────────────────────────────
  const addContact = () => {
    if (!newContactId.trim() || !newContactName.trim()) return;
    const c: Contact = { id: newContactId.trim(), displayName: newContactName.trim() };
    const updated    = [...contacts.filter(x => x.id !== c.id), c];
    setContacts(updated);
    saveContacts(updated);
    setNewContactId("");
    setNewContactName("");
    setShowAddContact(false);
    setActiveContact(c);
  };

  // ── Initiate call (VIP gate for video) ───────────────────────────────────
  const handleCall = (type: "audio" | "video") => {
    if (!activeContact) return;
    if (type === "video" && !features.isVIP) {
      navigate("/vip");
      return;
    }
    if (!rtc.wsReady) return;
    void rtc.startCall(activeContact.id, activeContact.displayName, type);
  };

  // ── Guest setup ──────────────────────────────────────────────────────────
  if (showSetup) {
    return (
      <div className="min-h-screen pb-20 bg-[#07070f] flex flex-col">
        <Header />
        <div className="flex-1 flex items-center justify-center px-4">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="w-full max-w-sm"
          >
            <div className="text-center mb-8">
              <div className="w-20 h-20 rounded-full bg-purple-500/15 border border-purple-500/20 flex items-center justify-center mx-auto mb-4">
                <MessageSquare className="w-10 h-10 text-purple-400" />
              </div>
              <h1 className="text-2xl font-black text-white">Welcome to Malik</h1>
              <p className="text-white/40 text-sm mt-2">E2EE messaging & calling. Enter a display name to start.</p>
              <div className="inline-flex items-center gap-1.5 text-white/25 text-xs mt-3">
                <Lock className="w-3 h-3" /> End-to-End Encrypted · No account required
              </div>
            </div>
            <div className="space-y-3">
              <input
                value={setupName}
                onChange={e => setSetupName(e.target.value)}
                onKeyDown={e => e.key === "Enter" && setupName.trim() && setDisplayName(setupName)}
                placeholder="Your display name…"
                className="w-full px-4 py-3.5 rounded-xl bg-white/6 border border-white/10 text-white placeholder:text-white/25 focus:outline-none focus:border-purple-500/50 text-sm"
                maxLength={32}
                autoFocus
              />
              <button
                onClick={() => setupName.trim() && setDisplayName(setupName)}
                disabled={!setupName.trim()}
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-500 text-white font-bold text-sm disabled:opacity-40 transition-opacity"
              >
                Continue to Malik
              </button>
            </div>
            <p className="text-white/15 text-[10px] text-center mt-4">
              Your User ID: {userId.slice(0, 12)}…  · Share this with contacts
            </p>
          </motion.div>
        </div>
        <BottomNav />
      </div>
    );
  }

  const activeMessages = activeContact ? (messages.get(activeContact.id) ?? []) : [];

  return (
    <div className="min-h-screen pb-20 bg-[#07070f] flex flex-col">
      <Header />

      {/* ── Incoming call overlay ─────────────────────────────────────── */}
      <AnimatePresence>
        {rtc.incomingCall && (
          <IncomingCallOverlay
            caller={rtc.incomingCall.fromName}
            callType={rtc.incomingCall.callType}
            onAccept={() => void rtc.acceptCall()}
            onReject={rtc.rejectCall}
          />
        )}
      </AnimatePresence>

      {/* ── Active call overlay ───────────────────────────────────────── */}
      <AnimatePresence>
        {(rtc.callState === "calling" || rtc.callState === "ringing" || rtc.callState === "connected") && (
          <ActiveCallView
            peerName={rtc.peerName}
            callType={rtc.callType}
            callState={rtc.callState}
            callSeconds={rtc.callSeconds}
            localStream={rtc.localStream}
            remoteStream={rtc.remoteStream}
            isMuted={rtc.isMuted}
            isCameraOff={rtc.isCameraOff}
            onToggleMute={rtc.toggleMute}
            onToggleCamera={rtc.toggleCamera}
            onHangUp={rtc.hangUp}
          />
        )}
      </AnimatePresence>

      {/* ── Main layout ───────────────────────────────────────────────── */}
      <div className="flex flex-1 overflow-hidden" style={{ height: "calc(100vh - 56px - 56px)" }}>

        {/* ── Contact list (hidden when chat open on mobile) ─────────── */}
        <div className={cn(
          "flex flex-col w-full md:w-72 border-r border-white/8 flex-shrink-0",
          activeContact && "hidden md:flex",
        )}>
          {/* Header */}
          <div className="px-4 py-4 border-b border-white/8">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h1 className="text-white font-bold text-lg flex items-center gap-2">
                  <MessageSquare className="w-5 h-5 text-purple-400" /> Malik
                  {subStatus.isVIP && <Crown className="w-4 h-4 text-yellow-400" />}
                </h1>
                <div className="flex items-center gap-1.5 text-[10px] mt-0.5">
                  {rtc.wsReady
                    ? <><Wifi className="w-3 h-3 text-emerald-400" /><span className="text-emerald-400">Connected</span></>
                    : <><WifiOff className="w-3 h-3 text-white/25" /><span className="text-white/25">Connecting…</span></>
                  }
                  <span className="text-white/15">· {rtc.onlineCount} online</span>
                </div>
              </div>
              <button
                onClick={() => setShowAddContact(true)}
                className="w-8 h-8 rounded-full bg-white/6 hover:bg-white/10 flex items-center justify-center transition-colors"
              >
                <Plus className="w-4 h-4 text-white/50" />
              </button>
            </div>

            {/* Your ID */}
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/4 border border-white/6">
              <Lock className="w-3 h-3 text-white/25 flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-white/60 text-xs font-medium">{displayName}</p>
                <p className="text-white/20 text-[9px] truncate">ID: {userId.slice(0, 16)}…</p>
              </div>
            </div>
          </div>

          {/* Add contact form */}
          <AnimatePresence>
            {showAddContact && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden border-b border-white/8"
              >
                <div className="p-4 space-y-2">
                  <p className="text-white/40 text-xs font-semibold">Add Contact</p>
                  <input
                    value={newContactId}
                    onChange={e => setNewContactId(e.target.value)}
                    placeholder="Their User ID (share yours above)"
                    className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-white text-xs placeholder:text-white/20 focus:outline-none focus:border-purple-500/40"
                  />
                  <input
                    value={newContactName}
                    onChange={e => setNewContactName(e.target.value)}
                    placeholder="Display name"
                    className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-white text-xs placeholder:text-white/20 focus:outline-none focus:border-purple-500/40"
                  />
                  <div className="flex gap-2">
                    <button onClick={() => setShowAddContact(false)} className="flex-1 py-2 rounded-lg bg-white/5 text-white/40 text-xs">Cancel</button>
                    <button onClick={addContact} className="flex-1 py-2 rounded-lg bg-purple-600 text-white text-xs font-semibold">Add</button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Contact list */}
          <div className="flex-1 overflow-y-auto">
            {contacts.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full gap-3 text-white/20 px-6 text-center">
                <Search className="w-8 h-8" />
                <p className="text-sm">No contacts yet</p>
                <p className="text-xs">Tap + to add a contact using their User ID</p>
              </div>
            ) : (
              contacts.map(c => (
                <button
                  key={c.id}
                  onClick={() => { setActiveContact(c); void ensureSharedKey(c); }}
                  className={cn(
                    "w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-white/4 transition-colors border-b border-white/4",
                    activeContact?.id === c.id && "bg-white/6",
                  )}
                >
                  <div className="w-10 h-10 rounded-full bg-purple-500/15 flex items-center justify-center flex-shrink-0">
                    <span className="text-purple-300 font-bold text-sm">{c.displayName[0]?.toUpperCase()}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-white/80 text-sm font-medium truncate">{c.displayName}</p>
                    <p className="text-white/25 text-xs truncate">
                      {(messages.get(c.id) ?? []).at(-1)?.text ?? "No messages yet"}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-white/15 flex-shrink-0" />
                </button>
              ))
            )}
          </div>

          {/* VIP upsell */}
          {!subStatus.isVIP && (
            <button
              onClick={() => navigate("/vip")}
              className="m-3 flex items-center gap-2 px-3 py-2.5 rounded-xl bg-yellow-500/8 border border-yellow-500/15 hover:border-yellow-500/30 transition-colors"
            >
              <Crown className="w-4 h-4 text-yellow-400 flex-shrink-0" />
              <div className="flex-1 text-left">
                <p className="text-yellow-300/80 text-xs font-semibold">Upgrade to VIP</p>
                <p className="text-white/25 text-[10px]">Unlimited HD calls · from $8.75/mo</p>
              </div>
            </button>
          )}
        </div>

        {/* ── Chat window ───────────────────────────────────────────────── */}
        <div className={cn(
          "flex flex-col flex-1",
          !activeContact && "hidden md:flex",
        )}>
          {activeContact ? (
            <>
              {/* Chat header */}
              <div className="flex items-center gap-3 px-4 py-3 border-b border-white/8 flex-shrink-0">
                <button onClick={() => setActiveContact(null)} className="md:hidden w-8 h-8 flex items-center justify-center">
                  <ArrowLeft className="w-5 h-5 text-white/50" />
                </button>
                <div className="w-9 h-9 rounded-full bg-purple-500/15 flex items-center justify-center flex-shrink-0">
                  <span className="text-purple-300 font-bold">{activeContact.displayName[0]?.toUpperCase()}</span>
                </div>
                <div className="flex-1">
                  <p className="text-white font-semibold text-sm">{activeContact.displayName}</p>
                  <p className="text-white/25 text-[10px] flex items-center gap-1">
                    <Lock className="w-2.5 h-2.5" /> End-to-End Encrypted
                  </p>
                </div>
                {/* Call buttons */}
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleCall("audio")}
                    disabled={!rtc.wsReady}
                    className="w-8 h-8 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 flex items-center justify-center transition-colors disabled:opacity-30"
                    title={!features.isVIP ? `Free: ${features.callMinutesPerDay} min/day` : "Unlimited audio call"}
                  >
                    <Phone className="w-4 h-4 text-emerald-400" />
                  </button>
                  <button
                    onClick={() => handleCall("video")}
                    disabled={!rtc.wsReady}
                    className={cn(
                      "w-8 h-8 rounded-full flex items-center justify-center transition-colors disabled:opacity-30",
                      features.isVIP
                        ? "bg-blue-500/15 hover:bg-blue-500/25"
                        : "bg-yellow-500/10 hover:bg-yellow-500/20",
                    )}
                    title={features.isVIP ? "HD video call" : "VIP required for video calls"}
                  >
                    {features.isVIP
                      ? <Video className="w-4 h-4 text-blue-400" />
                      : <Crown className="w-3.5 h-3.5 text-yellow-400" />
                    }
                  </button>
                </div>
              </div>

              {/* Messages */}
              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-2">
                {activeMessages.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-full gap-3 text-white/15 text-center">
                    <Lock className="w-8 h-8" />
                    <p className="text-sm">Messages are end-to-end encrypted.</p>
                    <p className="text-xs">Say something to {activeContact.displayName} 👋</p>
                  </div>
                ) : (
                  activeMessages.map(m => {
                    const isMine = m.senderId === userId;
                    return (
                      <div key={m.id} className={cn("flex", isMine ? "justify-end" : "justify-start")}>
                        <div className={cn(
                          "max-w-[75%] px-3.5 py-2.5 rounded-2xl text-sm",
                          isMine
                            ? "bg-purple-600 text-white rounded-br-sm"
                            : "bg-white/8 text-white/80 rounded-bl-sm border border-white/6",
                        )}>
                          <p className="leading-relaxed">{m.text}</p>
                          <p className={cn("text-[9px] mt-0.5", isMine ? "text-purple-200/50" : "text-white/20")}>
                            {m.createdAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                            {isMine && " · 🔒"}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={msgEndRef} />
              </div>

              {/* VIP banner for video call */}
              {!features.isVIP && (
                <div className="mx-4 mb-2 flex items-center gap-2 px-3 py-2 rounded-xl bg-yellow-500/6 border border-yellow-500/12">
                  <AlertCircle className="w-3.5 h-3.5 text-yellow-400 flex-shrink-0" />
                  <p className="text-yellow-300/60 text-[10px] flex-1">
                    Free tier: {features.callMinutesPerDay} min/day audio calls. Video calls require VIP.
                  </p>
                  <button onClick={() => navigate("/vip")} className="text-yellow-400 text-[10px] font-bold flex items-center gap-0.5">
                    Upgrade <ChevronRight className="w-3 h-3" />
                  </button>
                </div>
              )}

              {/* Message input */}
              <div className="px-4 pb-4 pt-2 flex-shrink-0">
                <div className="flex items-center gap-2 bg-white/5 border border-white/10 rounded-2xl px-4 pr-2 py-1.5 focus-within:border-purple-500/40 transition-colors">
                  <input
                    value={inputText}
                    onChange={e => setInputText(e.target.value)}
                    onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void handleSend(); } }}
                    placeholder={`Message ${activeContact.displayName}…`}
                    className="flex-1 bg-transparent text-white text-sm placeholder:text-white/20 focus:outline-none py-1.5"
                  />
                  <button
                    onClick={() => void handleSend()}
                    disabled={!inputText.trim()}
                    className="w-8 h-8 rounded-full bg-purple-600 disabled:bg-white/6 flex items-center justify-center transition-colors disabled:opacity-40"
                  >
                    <Send className="w-3.5 h-3.5 text-white" />
                  </button>
                </div>
                <p className="text-white/15 text-[9px] text-center mt-1.5 flex items-center justify-center gap-1">
                  <Lock className="w-2.5 h-2.5" /> Messages encrypted on your device · Server stores ciphertext only
                </p>
              </div>
            </>
          ) : (
            /* Empty state */
            <div className="flex-1 flex flex-col items-center justify-center gap-4 text-white/20 text-center px-8">
              <MessageSquare className="w-12 h-12" />
              <div>
                <p className="text-lg font-semibold text-white/30">Select a conversation</p>
                <p className="text-sm mt-1">Choose a contact from the list, or add a new one with +</p>
              </div>
            </div>
          )}
        </div>
      </div>

      <BottomNav />
    </div>
  );
}
