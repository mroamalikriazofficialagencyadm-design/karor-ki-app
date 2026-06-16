/**
 * useWebRTC — WebRTC peer-to-peer calling hook with WebSocket signaling.
 *
 * Features:
 *   • Audio and HD video calls via WebRTC (peer-to-peer, no media relay)
 *   • E2EE: DTLS-SRTP is mandatory per WebRTC spec — all media is encrypted
 *     end-to-end at the transport layer (cannot be disabled or intercepted)
 *   • STUN: Google's free public STUN servers for NAT traversal
 *   • Signaling: WebSocket server at /api/malik/ws (our own Express server)
 *   • Call state machine: idle → calling/ringing → connected → ended
 *
 * TURN servers:
 *   Not configured by default. Add TURN credentials via the iceCandidates config
 *   below for production deployments on strict NAT/corporate networks.
 *   (Free TURN options: metered.ca demo account, Coturn self-hosted)
 */
import { useEffect, useRef, useState, useCallback } from "react";

// ── Types ─────────────────────────────────────────────────────────────────────

export type CallState = "idle" | "calling" | "ringing" | "connected" | "ended" | "error";
export type CallType  = "audio" | "video";

export interface IncomingCall {
  from:     string;
  fromName: string;
  callType: CallType;
}

export interface UseWebRTCOptions {
  userId:      string;
  displayName: string;
  onMessage?:  (msg: WsSignalMsg) => void;
}

export interface WsSignalMsg {
  type:      string;
  from?:     string;
  fromName?: string;
  to?:       string;
  [k: string]: unknown;
}

// ── ICE config ────────────────────────────────────────────────────────────────

const ICE_SERVERS: RTCIceServer[] = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
];

// ── Hook ──────────────────────────────────────────────────────────────────────

export function useWebRTC({ userId, displayName, onMessage }: UseWebRTCOptions) {
  const wsRef   = useRef<WebSocket | null>(null);
  const pcRef   = useRef<RTCPeerConnection | null>(null);
  const localStreamRef  = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);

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

  const callTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── WS URL ────────────────────────────────────────────────────────────────
  const wsUrl = (() => {
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const base  = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
    return `${proto}//${window.location.host}${base}/api/malik/ws`;
  })();

  // ── Send via WS ────────────────────────────────────────────────────────────
  const wsSend = useCallback((payload: object) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  // ── Create RTCPeerConnection ───────────────────────────────────────────────
  const createPc = useCallback((stream: MediaStream): RTCPeerConnection => {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    pcRef.current = pc;

    // Add local tracks
    stream.getTracks().forEach(t => pc.addTrack(t, stream));

    // Collect ICE candidates and send to peer
    pc.onicecandidate = ({ candidate }) => {
      if (candidate) {
        wsSend({ type: "ice-candidate", to: peerId, candidate: candidate.toJSON() });
      }
    };

    // Receive remote stream
    pc.ontrack = ({ streams }) => {
      if (streams[0]) {
        remoteStreamRef.current = streams[0];
        setRemoteStream(streams[0]);
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "disconnected" || pc.connectionState === "failed") {
        void hangUp();
      }
    };

    return pc;
  }, [peerId, wsSend]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Get user media ─────────────────────────────────────────────────────────
  const getMedia = useCallback(async (type: CallType): Promise<MediaStream> => {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: type === "video" ? { width: 1280, height: 720 } : false,
    });
    localStreamRef.current = stream;
    setLocalStream(stream);
    return stream;
  }, []);

  // ── Start outgoing call ────────────────────────────────────────────────────
  const startCall = useCallback(async (targetId: string, targetName: string, type: CallType) => {
    if (callState !== "idle") return;
    setPeerId(targetId);
    setPeerName(targetName);
    setCallType(type);
    setCallState("calling");

    wsSend({ type: "call-request", to: targetId, fromName: displayName, callType: type });

    try {
      const stream = await getMedia(type);
      const pc     = createPc(stream);
      const offer  = await pc.createOffer();
      await pc.setLocalDescription(offer);
      // Offer will be sent after call is accepted (in call-accept handler)
    } catch {
      setCallState("error");
    }
  }, [callState, displayName, wsSend, getMedia, createPc]);

  // ── Accept incoming call ───────────────────────────────────────────────────
  const acceptCall = useCallback(async () => {
    if (!incomingCall) return;
    const { from, fromName, callType: type } = incomingCall;
    setPeerId(from);
    setPeerName(fromName);
    setCallType(type);
    setIncomingCall(null);

    wsSend({ type: "call-accept", to: from });

    try {
      const stream = await getMedia(type);
      createPc(stream);
      // Peer will send us an offer which we handle in the 'offer' message handler
    } catch {
      setCallState("error");
    }
  }, [incomingCall, wsSend, getMedia, createPc]);

  // ── Reject incoming call ───────────────────────────────────────────────────
  const rejectCall = useCallback(() => {
    if (!incomingCall) return;
    wsSend({ type: "call-reject", to: incomingCall.from, reason: "rejected" });
    setIncomingCall(null);
  }, [incomingCall, wsSend]);

  // ── Hang up ────────────────────────────────────────────────────────────────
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
    if (peerId) wsSend({ type: "call-end", to: peerId });
    setPeerId("");
    setPeerName("");
    setCallState("idle");
  }, [peerId, wsSend]);

  // ── Toggle mute ───────────────────────────────────────────────────────────
  const toggleMute = useCallback(() => {
    localStreamRef.current?.getAudioTracks().forEach(t => {
      t.enabled = !t.enabled;
    });
    setIsMuted(m => !m);
  }, []);

  // ── Toggle camera ─────────────────────────────────────────────────────────
  const toggleCamera = useCallback(() => {
    localStreamRef.current?.getVideoTracks().forEach(t => {
      t.enabled = !t.enabled;
    });
    setIsCameraOff(c => !c);
  }, []);

  // ── WS message handler ────────────────────────────────────────────────────
  const handleWsMessage = useCallback(async (raw: string) => {
    const msg = JSON.parse(raw) as WsSignalMsg;
    onMessage?.(msg);

    switch (msg.type) {
      case "registered":
        setOnlineCount(Number(msg["onlineCount"] ?? 0));
        setWsReady(true);
        break;

      case "call-request":
        setIncomingCall({
          from:     String(msg.from ?? ""),
          fromName: String(msg["fromName"] ?? "Unknown"),
          callType: (msg["callType"] as CallType) ?? "audio",
        });
        break;

      case "call-accept": {
        // Send offer to peer now that they accepted
        const pc = pcRef.current;
        if (!pc) break;
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        wsSend({ type: "offer", to: String(msg.from ?? peerId), sdp: offer.sdp });
        break;
      }

      case "call-reject":
        setCallState("ended");
        setTimeout(hangUp, 1500);
        break;

      case "call-unavailable":
        setCallState("error");
        setTimeout(hangUp, 2000);
        break;

      case "offer": {
        const pc2 = pcRef.current;
        if (!pc2) break;
        await pc2.setRemoteDescription(new RTCSessionDescription({ type: "offer", sdp: String(msg["sdp"] ?? "") }));
        const answer = await pc2.createAnswer();
        await pc2.setLocalDescription(answer);
        wsSend({ type: "answer", to: String(msg.from ?? ""), sdp: answer.sdp });
        setCallState("connected");
        startCallTimer();
        break;
      }

      case "answer": {
        const pc3 = pcRef.current;
        if (!pc3) break;
        await pc3.setRemoteDescription(new RTCSessionDescription({ type: "answer", sdp: String(msg["sdp"] ?? "") }));
        setCallState("connected");
        startCallTimer();
        break;
      }

      case "ice-candidate": {
        const pc4 = pcRef.current;
        if (!pc4) break;
        try {
          await pc4.addIceCandidate(new RTCIceCandidate(msg["candidate"] as RTCIceCandidateInit));
        } catch { /* ignore stale candidates */ }
        break;
      }

      case "call-end":
        setCallState("ended");
        setTimeout(hangUp, 1000);
        break;
    }
  }, [peerId, wsSend, hangUp, onMessage]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Call timer ────────────────────────────────────────────────────────────
  function startCallTimer() {
    setCallSeconds(0);
    callTimerRef.current = setInterval(() => setCallSeconds(s => s + 1), 1000);
  }

  // ── Connect WS on mount ───────────────────────────────────────────────────
  useEffect(() => {
    if (!userId || !displayName) return;

    const connect = () => {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: "register", userId, displayName }));
      };

      ws.onmessage = (e) => { void handleWsMessage(String(e.data)); };

      ws.onclose = () => {
        setWsReady(false);
        // Reconnect after 3s
        setTimeout(connect, 3000);
      };

      ws.onerror = () => ws.close();
    };

    connect();

    return () => {
      wsRef.current?.close(1000, "component unmount");
    };
  }, [userId, displayName]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Expose wsSend for chat messages ──────────────────────────────────────
  const sendChatMessage = useCallback((toId: string, encryptedContent: string, iv: string, roomId: string) => {
    wsSend({ type: "chat-message", to: toId, encryptedContent, iv, roomId });
  }, [wsSend]);

  return {
    callState, callType, peerId, peerName,
    incomingCall, localStream, remoteStream,
    isMuted, isCameraOff, callSeconds, onlineCount, wsReady,
    startCall, acceptCall, rejectCall, hangUp,
    toggleMute, toggleCamera, sendChatMessage,
  };
}
