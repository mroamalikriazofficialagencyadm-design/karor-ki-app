/**
 * Malik WebSocket Signaling Server
 *
 * Handles WebRTC call signaling + real-time chat delivery.
 * Attaches to the existing HTTP server at path /api/malik/ws.
 *
 * Protocol (JSON messages):
 *   register          — client identifies itself (userId + displayName)
 *   call-request      — initiate call to another user
 *   call-accept       — accept incoming call
 *   call-reject       — reject incoming call
 *   offer             — WebRTC SDP offer (forwarded to callee)
 *   answer            — WebRTC SDP answer (forwarded to caller)
 *   ice-candidate     — ICE candidate (forwarded to peer)
 *   call-end          — terminate active call
 *   chat-message      — real-time chat delivery (E2EE ciphertext only)
 *
 * Security:
 *   • No plaintext message content ever transits the server for chat.
 *   • SDP offers/answers transit the server but media is DTLS-SRTP encrypted
 *     end-to-end by the WebRTC spec (cannot be disabled).
 *   • The server acts as a pure relay/signaling proxy.
 */
import { WebSocketServer, WebSocket } from "ws";
import type { Server } from "http";
import { logger } from "./logger.js";

interface WsClient {
  userId:      string;
  displayName: string;
  ws:          WebSocket;
  connectedAt: Date;
}

type SignalMsg = {
  type: string;
  to?:  string;
  from?: string;
  [k: string]: unknown;
};

// userId → WsClient mapping — kept in module scope (single-process)
const clients = new Map<string, WsClient>();

function send(ws: WebSocket, payload: object): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function relay(toUserId: string, msg: object): boolean {
  const target = clients.get(toUserId);
  if (!target || target.ws.readyState !== WebSocket.OPEN) return false;
  send(target.ws, msg);
  return true;
}

const RELAY_TYPES = new Set([
  "call-request", "call-accept", "call-reject",
  "offer", "answer", "ice-candidate", "call-end",
  "chat-message",
]);

export function createMalikWsServer(httpServer: Server): WebSocketServer {
  const wss = new WebSocketServer({ server: httpServer, path: "/api/malik/ws" });

  wss.on("connection", (ws, req) => {
    const ip = (req.headers["x-forwarded-for"] as string | undefined) ?? req.socket.remoteAddress ?? "?";
    logger.info({ ip }, "Malik WS: client connected");

    let clientId: string | null = null;

    ws.on("message", (raw) => {
      let msg: SignalMsg;
      try {
        msg = JSON.parse(raw.toString()) as SignalMsg;
      } catch {
        send(ws, { type: "error", code: "BAD_JSON" });
        return;
      }

      // ── register ─────────────────────────────────────────────────────────
      if (msg.type === "register") {
        const userId      = String(msg["userId"]      ?? "").trim().slice(0, 64);
        const displayName = String(msg["displayName"] ?? "Anonymous").trim().slice(0, 32);
        if (!userId) { send(ws, { type: "error", code: "INVALID_USER_ID" }); return; }

        // Evict any stale connection for this userId
        const stale = clients.get(userId);
        if (stale && stale.ws !== ws) {
          stale.ws.close(1000, "replaced");
        }

        clientId = userId;
        clients.set(userId, { userId, displayName, ws, connectedAt: new Date() });
        send(ws, { type: "registered", userId, onlineCount: clients.size });
        logger.info({ userId, displayName, onlineCount: clients.size }, "Malik WS: user registered");
        return;
      }

      // All other messages require registration
      if (!clientId) {
        send(ws, { type: "error", code: "NOT_REGISTERED" });
        return;
      }

      // ── relay messages ────────────────────────────────────────────────────
      if (RELAY_TYPES.has(msg.type)) {
        const to = String(msg.to ?? "");
        if (!to) { send(ws, { type: "error", code: "MISSING_TO" }); return; }

        const delivered = relay(to, { ...msg, from: clientId });

        // If call-request failed to deliver, inform caller the user is offline
        if (!delivered && msg.type === "call-request") {
          send(ws, { type: "call-unavailable", userId: to, reason: "offline" });
        }
        return;
      }

      logger.warn({ type: msg.type, userId: clientId }, "Malik WS: unhandled message type");
    });

    ws.on("close", () => {
      if (clientId) {
        clients.delete(clientId);
        logger.info({ userId: clientId, onlineCount: clients.size }, "Malik WS: user disconnected");
        clientId = null;
      }
    });

    ws.on("error", (err) => {
      logger.warn({ err, userId: clientId ?? "unregistered" }, "Malik WS: socket error");
    });
  });

  logger.info("Malik WebSocket signaling server active at /api/malik/ws");
  return wss;
}

/** Returns count of currently connected users */
export function getMalikOnlineCount(): number {
  return clients.size;
}
