/**
 * useWebRTC — WebRTC peer-to-peer calling with Supabase Realtime signaling.
 *
 * Signaling transport: Supabase Realtime Broadcast channels (free tier).
 *   • Each user subscribes to their personal inbox: `inbox:${userId}`
 *   • Call negotiation uses a shared ephemeral channel: `call:${roomId}`
 *   • No message content is stored — broadcast channels are ephemeral
 *
 * E2EE:
 *   • All call media uses DTLS-SRTP (mandatory per WebRTC spec — cannot be disabled)
 *   • Signaling payloads (SDP offer/answer) transit Supabase Broadcast but
 *     media itself is peer-to-peer and encrypted at the DTLS layer
 *
 * Fallback:
 *   When Supabase is not configured, falls back to the custom WS server at
 *   /api/malik/ws (kept for development without Supabase credentials).
 *
 * STUN: Google's free public servers (no TURN needed for same-network demos).
 * TURN: Add credentials to ICE_SERVERS for production across strict NATs.
 */
import { useEffect, useRef, useState, useCallback } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";

// ── Types ─────────────────────────────────────────────────────────────────────

export type CallState = "idle" | "calling" | "ringing" | "connected" | "ended" | "error";
export type CallType  = "audio" | "video";

export interface IncomingCall {
  from:       string;
  fromName:   string;
  callType:   CallType;
  callRoomId: string;
}

export interface WsSignalMsg {
  type:      string;
  from?:     string;
  fromName?: string;
  to?:       string;
  [k: string]: unknown;
}

export interface UseWebRTCOptions {
  userId:      string;
  displayName: string;
  onMessage?:  (msg: WsSignalMsg) => void;
}

// ── ICE config ────────────────────────────────────────────────────────────────

const ICE_SERVERS: RTCIceServer[] = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
];

// ── Hook ──────────────────────────────────────────────────────────────────────

export function useWebRTC({ userId, displayName, onMessage }: UseWebRTCOptions) {
  // WS fallback refs (when Supabase not configured)
  const wsRef   = useRef<WebSocket | null>(null);
  // Supabase channel refs
  const inboxRef    = useRef<RealtimeChannel | null>(null);
  const callChanRef = useRef<RealtimeChannel | null>(null);

  const pcRef              = useRef<RTCPeerConnection | null>(null);
  const localStreamRef     = useRef<MediaStream | null>(null);
  const remoteStreamRef    = useRef<MediaStream | null>(null);
  const callTimerRef       = useRef<ReturnType<typeof setInterval> | null>(null);
  const currentCallRoomRef = useRef<string>("");

  const [callState,    setCallState]    = useState<CallState>("idle");
  const [callType,     setCallType]     = useState<CallType>("audio");
  const [peerId,       setPeerId]       = useState<string>("");
  const [peerName,     setPeerName]     = useState<string>("");
  const [incomingCall, setIncomingCall] = useState<IncomingCall | null>(null);
  const [localStream,  setLocalStream]  = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [isMuted,      setIsMuted]      = useState(false);
  const [isCameraOff,  setIsCameraOff]  = useState(false);
  const [callSeconds,  setCallSeconds]  = useState(0);
  const [onlineCount,  setOnlineCount]  = useState(0);
  const [wsReady,      setWsReady]      = useState(false);

  // ── Derived call room ID (sorted for consistency) ─────────────────────────
  const callRoomId = useCallback((a: string, b: string) =>
    [a, b].sort().join("--"), []);

  // ── Broadcast via Supabase or WS fallback ─────────────────────────────────
  const broadcast = useCallback(async (channelName: string, event: string, payload: object) => {
    if (isSupabaseConfigured && supabase) {
      const ch = supabase.channel(channelName);
      await ch.subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await ch.send({ type: "broadcast", event, payload });
          // Leave the temp channel after sending
          setTimeout(() => { void supabase?.removeChannel(ch); }, 500);
        }
      });
    } else {
      // WS fallback
      wsRef.current?.readyState === WebSocket.OPEN &&
        wsRef.current.send(JSON.stringify({ type: event, ...payload }));
    }
  }, []);

  // ── Get user media ─────────────────────────────────────────────────────────
  const getMedia = useCallback(async (type: CallType): Promise<MediaStream> => {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: type === "video" ? { width: 1280, height: 720, facingMode: "user" } : false,
    });
    localStreamRef.current = stream;
    setLocalStream(stream);
    return stream;
  }, []);

  // ── Build RTCPeerConnection ────────────────────────────────────────────────
  const createPc = useCallback((stream: MediaStream, targetId: string): RTCPeerConnection => {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    pcRef.current = pc;
    stream.getTracks().forEach(t => pc.addTrack(t, stream));

    pc.onicecandidate = ({ candidate }) => {
      if (!candidate) return;
      void broadcast(
        `call:${currentCallRoomRef.current}`,
        "ice-candidate",
        { from: userId, to: targetId, candidate: candidate.toJSON() },
      );
    };

    pc.ontrack = ({ streams }) => {
      if (streams[0]) { remoteStreamRef.current = streams[0]; setRemoteStream(streams[0]); }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "disconnected" || pc.connectionState === "failed") {
        void hangUp();
      }
    };

    return pc;
  }, [userId, broadcast]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Start call timer ──────────────────────────────────────────────────────
  function startTimer() {
    setCallSeconds(0);
    callTimerRef.current = setInterval(() => setCallSeconds(s => s + 1), 1000);
  }

  // ── Hang up ───────────────────────────────────────────────────────────────
  const hangUp = useCallback(() => {
    if (callTimerRef.current) clearInterval(callTimerRef.current);
    localStreamRef.current?.getTracks().forEach(t => t.stop());
    remoteStreamRef.current?.getTracks().forEach(t => t.stop());
    pcRef.current?.close();
    pcRef.current = null;
    localStreamRef.current  = null;
    remoteStreamRef.current = null;
    setLocalStream(null);
    setRemoteStream(null);
    setCallSeconds(0);
    setIsMuted(false);
    setIsCameraOff(false);

    if (peerId && currentCallRoomRef.current) {
      void broadcast(`call:${currentCallRoomRef.current}`, "call-end", { from: userId, to: peerId });
    }

    // Remove call channel
    if (callChanRef.current) {
      void supabase?.removeChannel(callChanRef.current);
      callChanRef.current = null;
    }

    setPeerId("");
    setPeerName("");
    currentCallRoomRef.current = "";
    setCallState("idle");
  }, [peerId, userId, broadcast]);

  // ── Subscribe to call channel (SDP exchange) ──────────────────────────────
  const joinCallChannel = useCallback((roomId: string, onOffer?: (sdp: string) => Promise<void>) => {
    if (!isSupabaseConfigured || !supabase) return;
    if (callChanRef.current) void supabase.removeChannel(callChanRef.current);

    currentCallRoomRef.current = roomId;
    const ch = supabase.channel(`call:${roomId}`, { config: { broadcast: { self: false } } });

    ch.on("broadcast", { event: "offer" }, async ({ payload }: { payload: Record<string, unknown> }) => {
      if (String(payload["to"] ?? "") !== userId) return;
      const pc = pcRef.current;
      if (!pc) return;
      await pc.setRemoteDescription(new RTCSessionDescription({ type: "offer", sdp: String(payload["sdp"] ?? "") }));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await broadcast(`call:${roomId}`, "answer", { from: userId, to: String(payload["from"] ?? ""), sdp: answer.sdp });
      setCallState("connected");
      startTimer();
      onOffer?.(String(payload["sdp"] ?? ""));
    });

    ch.on("broadcast", { event: "answer" }, async ({ payload }: { payload: Record<string, unknown> }) => {
      if (String(payload["to"] ?? "") !== userId) return;
      const pc = pcRef.current;
      if (!pc) return;
      await pc.setRemoteDescription(new RTCSessionDescription({ type: "answer", sdp: String(payload["sdp"] ?? "") }));
      setCallState("connected");
      startTimer();
    });

    ch.on("broadcast", { event: "ice-candidate" }, async ({ payload }: { payload: Record<string, unknown> }) => {
      if (String(payload["to"] ?? "") !== userId) return;
      try { await pcRef.current?.addIceCandidate(new RTCIceCandidate(payload["candidate"] as RTCIceCandidateInit)); } catch { /* stale */ }
    });

    ch.on("broadcast", { event: "call-end" }, ({ payload }: { payload: Record<string, unknown> }) => {
      if (String(payload["to"] ?? "") !== userId) return;
      setCallState("ended");
      setTimeout(hangUp, 1000);
    });

    ch.subscribe();
    callChanRef.current = ch;
  }, [userId, broadcast, hangUp]);

  // ── Start outgoing call ───────────────────────────────────────────────────
  const startCall = useCallback(async (targetId: string, targetName: string, type: CallType) => {
    if (callState !== "idle") return;
    const roomId = callRoomId(userId, targetId);
    setPeerId(targetId);
    setPeerName(targetName);
    setCallType(type);
    setCallState("calling");
    currentCallRoomRef.current = roomId;

    try {
      const stream = await getMedia(type);
      const pc     = createPc(stream, targetId);

      // Subscribe to call channel to receive answer/ICE
      joinCallChannel(roomId);

      // Notify callee's inbox
      await broadcast(`inbox:${targetId}`, "call-request", {
        from: userId, fromName: displayName, to: targetId, callType: type, callRoomId: roomId,
      });

      // Create and send offer
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await broadcast(`call:${roomId}`, "offer", { from: userId, to: targetId, sdp: offer.sdp });
    } catch {
      setCallState("error");
    }
  }, [callState, userId, displayName, callRoomId, getMedia, createPc, joinCallChannel, broadcast]);

  // ── Accept incoming call ──────────────────────────────────────────────────
  const acceptCall = useCallback(async () => {
    if (!incomingCall) return;
    const { from, fromName, callType: type, callRoomId: roomId } = incomingCall;
    setPeerId(from);
    setPeerName(fromName);
    setCallType(type);
    setIncomingCall(null);
    currentCallRoomRef.current = roomId;

    try {
      const stream = await getMedia(type);
      createPc(stream, from);
      // Subscribe to call channel — will receive offer via joinCallChannel
      joinCallChannel(roomId);
      // Notify caller we accepted
      await broadcast(`inbox:${from}`, "call-accept", { from: userId, to: from, callRoomId: roomId });
    } catch {
      setCallState("error");
    }
  }, [incomingCall, userId, getMedia, createPc, joinCallChannel, broadcast]);

  // ── Reject call ───────────────────────────────────────────────────────────
  const rejectCall = useCallback(() => {
    if (!incomingCall) return;
    void broadcast(`inbox:${incomingCall.from}`, "call-reject", { from: userId, to: incomingCall.from });
    setIncomingCall(null);
  }, [incomingCall, userId, broadcast]);

  // ── Toggle mute / camera ──────────────────────────────────────────────────
  const toggleMute   = useCallback(() => {
    localStreamRef.current?.getAudioTracks().forEach(t => { t.enabled = !t.enabled; });
    setIsMuted(m => !m);
  }, []);

  const toggleCamera = useCallback(() => {
    localStreamRef.current?.getVideoTracks().forEach(t => { t.enabled = !t.enabled; });
    setIsCameraOff(c => !c);
  }, []);

  // ── Subscribe to inbox (Supabase) or WS (fallback) ────────────────────────
  useEffect(() => {
    if (!userId || !displayName) return;

    if (isSupabaseConfigured && supabase) {
      // Subscribe to personal inbox channel
      const inbox = supabase.channel(`inbox:${userId}`, { config: { broadcast: { self: false } } });

      inbox.on("broadcast", { event: "call-request" }, ({ payload }: { payload: Record<string, unknown> }) => {
        setIncomingCall({
          from:       String(payload["from"]       ?? ""),
          fromName:   String(payload["fromName"]   ?? "Unknown"),
          callType:   (payload["callType"] as CallType) ?? "audio",
          callRoomId: String(payload["callRoomId"] ?? ""),
        });
      });

      inbox.on("broadcast", { event: "call-reject" }, ({ payload }: { payload: Record<string, unknown> }) => {
        if (String(payload["to"] ?? "") === userId) { setCallState("ended"); setTimeout(hangUp, 1500); }
      });

      inbox.on("broadcast", { event: "call-accept" }, ({ payload }: { payload: Record<string, unknown> }) => {
        if (String(payload["to"] ?? "") === userId) {
          // Caller gets this — they already sent offer, just update UI
          setCallState("calling");
        }
      });

      inbox.on("broadcast", { event: "chat-message" }, ({ payload }: { payload: Record<string, unknown> }) => {
        onMessage?.({ type: "chat-message", ...payload });
      });

      inbox.subscribe((status) => {
        setWsReady(status === "SUBSCRIBED");
      });

      inboxRef.current = inbox;
      return () => { void supabase?.removeChannel(inbox); };
    } else {
      // ── WS fallback ──────────────────────────────────────────────────────
      const wsUrl = (() => {
        const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
        const base  = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
        return `${proto}//${window.location.host}${base}/api/malik/ws`;
      })();

      const connect = () => {
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;
        ws.onopen = () => ws.send(JSON.stringify({ type: "register", userId, displayName }));
        ws.onmessage = (e) => {
          try {
            const msg = JSON.parse(String(e.data)) as WsSignalMsg;
            onMessage?.(msg);
            switch (msg.type) {
              case "registered":     setOnlineCount(Number(msg["onlineCount"] ?? 0)); setWsReady(true); break;
              case "call-request":   setIncomingCall({ from: String(msg.from ?? ""), fromName: String(msg["fromName"] ?? ""), callType: (msg["callType"] as CallType) ?? "audio", callRoomId: "" }); break;
              case "call-reject":    setCallState("ended"); setTimeout(hangUp, 1500); break;
              case "call-unavailable": setCallState("error"); setTimeout(hangUp, 2000); break;
              case "call-end":       setCallState("ended"); setTimeout(hangUp, 1000); break;
            }
          } catch { /* parse error */ }
        };
        ws.onclose  = () => { setWsReady(false); setTimeout(connect, 3000); };
        ws.onerror  = () => ws.close();
      };
      connect();
      return () => wsRef.current?.close(1000, "unmount");
    }
  }, [userId, displayName]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Chat via inbox broadcast ──────────────────────────────────────────────
  const sendChatMessage = useCallback(async (toId: string, encryptedContent: string, iv: string, roomId: string) => {
    if (isSupabaseConfigured && supabase) {
      await broadcast(`inbox:${toId}`, "chat-message", { from: userId, encryptedContent, iv, roomId });
    } else {
      wsRef.current?.readyState === WebSocket.OPEN &&
        wsRef.current.send(JSON.stringify({ type: "chat-message", to: toId, encryptedContent, iv, roomId }));
    }
  }, [userId, broadcast]);

  return {
    callState, callType, peerId, peerName,
    incomingCall, localStream, remoteStream,
    isMuted, isCameraOff, callSeconds, onlineCount, wsReady,
    startCall, acceptCall, rejectCall, hangUp,
    toggleMute, toggleCamera, sendChatMessage,
  };
}
