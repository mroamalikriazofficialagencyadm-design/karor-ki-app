/**
 * In-memory UGC live state store.
 * Keeps active live sessions, viewer counts, real-time gift feeds, and chat.
 * Data survives hot-reloads; resets on server restart (by design — live sessions are ephemeral).
 */

export interface LiveGiftEvent {
  id:          string;
  sessionId:   string;
  senderId:    string;
  senderName:  string;
  giftType:    GiftType;
  coinValue:   number;
  message?:    string;
  sentAt:      string;  // ISO
}

export interface LiveChatMessage {
  id:         string;
  sessionId:  string;
  senderId:   string;
  senderName: string;
  text:       string;
  sentAt:     string;
}

export interface LiveSessionState {
  sessionId:     string;
  userId:        string;
  title:         string;
  category:      string;
  viewerCount:   number;
  totalCoins:    number;
  gifts:         LiveGiftEvent[];      // last 50
  chat:          LiveChatMessage[];    // last 100
  startedAt:     string;
  isActive:      boolean;
  thumbnailUrl?: string;
}

export type GiftType =
  | "rose" | "star" | "diamond" | "rocket"
  | "crown" | "gift_box" | "heart" | "fire";

export const GIFT_CATALOG: Record<GiftType, { emoji: string; coins: number; label: string }> = {
  rose:     { emoji: "🌹", coins: 10,  label: "Rose" },
  heart:    { emoji: "💝", coins: 20,  label: "Heart" },
  star:     { emoji: "⭐", coins: 25,  label: "Star" },
  gift_box: { emoji: "🎁", coins: 50,  label: "Gift Box" },
  diamond:  { emoji: "💎", coins: 100, label: "Diamond" },
  fire:     { emoji: "🔥", coins: 150, label: "Fire" },
  rocket:   { emoji: "🚀", coins: 200, label: "Rocket" },
  crown:    { emoji: "👑", coins: 500, label: "Crown" },
};

// Global in-memory store
const sessions = new Map<string, LiveSessionState>();

// Simulate gradual viewer count growth for active sessions
setInterval(() => {
  for (const [, state] of sessions) {
    if (!state.isActive) continue;
    // Randomised ±5% fluctuation to simulate real viewer drift
    const delta = Math.floor((Math.random() - 0.4) * 20);
    state.viewerCount = Math.max(1, state.viewerCount + delta);
  }
}, 5_000);

export function createSession(
  sessionId: string,
  userId: string,
  title: string,
  category = "general",
  thumbnailUrl?: string,
): LiveSessionState {
  const state: LiveSessionState = {
    sessionId,
    userId,
    title,
    category,
    viewerCount: Math.floor(Math.random() * 50) + 5, // seed viewers
    totalCoins: 0,
    gifts: [],
    chat: [],
    startedAt: new Date().toISOString(),
    isActive: true,
    thumbnailUrl,
  };
  sessions.set(sessionId, state);
  return state;
}

export function getSession(sessionId: string): LiveSessionState | undefined {
  return sessions.get(sessionId);
}

export function endSession(sessionId: string): boolean {
  const s = sessions.get(sessionId);
  if (!s) return false;
  s.isActive = false;
  return true;
}

export function getActiveSessions(): LiveSessionState[] {
  return [...sessions.values()].filter((s) => s.isActive);
}

export function addGift(
  sessionId: string,
  senderId: string,
  senderName: string,
  giftType: GiftType,
  message?: string,
): LiveGiftEvent | null {
  const s = sessions.get(sessionId);
  if (!s || !s.isActive) return null;
  const catalog = GIFT_CATALOG[giftType];
  const event: LiveGiftEvent = {
    id:        `gift_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    sessionId,
    senderId,
    senderName,
    giftType,
    coinValue: catalog.coins,
    message,
    sentAt:    new Date().toISOString(),
  };
  s.gifts.unshift(event);
  if (s.gifts.length > 50) s.gifts.pop();
  s.totalCoins += catalog.coins;
  return event;
}

export function addChatMessage(
  sessionId: string,
  senderId: string,
  senderName: string,
  text: string,
): LiveChatMessage | null {
  const s = sessions.get(sessionId);
  if (!s || !s.isActive) return null;
  const msg: LiveChatMessage = {
    id:         `chat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    sessionId,
    senderId,
    senderName,
    text:       text.slice(0, 200),   // hard cap
    sentAt:     new Date().toISOString(),
  };
  s.chat.push(msg);
  if (s.chat.length > 100) s.chat.shift();
  return msg;
}

export function getSessionEvents(sessionId: string, since?: string): {
  viewerCount: number;
  totalCoins: number;
  gifts: LiveGiftEvent[];
  chat: LiveChatMessage[];
} | null {
  const s = sessions.get(sessionId);
  if (!s) return null;
  const cutoff = since ? new Date(since).getTime() : 0;
  return {
    viewerCount: s.viewerCount,
    totalCoins:  s.totalCoins,
    gifts:       since ? s.gifts.filter((g) => new Date(g.sentAt).getTime() > cutoff) : s.gifts.slice(0, 20),
    chat:        since ? s.chat.filter((c)  => new Date(c.sentAt).getTime() > cutoff) : s.chat.slice(-30),
  };
}
