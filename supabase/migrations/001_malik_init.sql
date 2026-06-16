-- ============================================================
-- Malik Schema for Supabase (free tier compatible)
-- Run this in your Supabase project → SQL Editor → New Query
-- ============================================================

-- ── malik_rooms ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS malik_rooms (
  id          TEXT PRIMARY KEY,               -- nanoid from client
  type        TEXT NOT NULL CHECK (type IN ('direct', 'group')),
  name        TEXT,                           -- null for 1:1
  created_by  UUID NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE malik_rooms ENABLE ROW LEVEL SECURITY;

-- Members can view rooms they belong to
CREATE POLICY "Members view their rooms"
  ON malik_rooms FOR SELECT
  USING (
    auth.uid() IN (
      SELECT user_id FROM malik_room_members WHERE room_id = malik_rooms.id
    )
  );

CREATE POLICY "Users create rooms"
  ON malik_rooms FOR INSERT
  WITH CHECK (auth.uid() = created_by);

-- ── malik_room_members ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS malik_room_members (
  id            BIGSERIAL PRIMARY KEY,
  room_id       TEXT        NOT NULL REFERENCES malik_rooms(id) ON DELETE CASCADE,
  user_id       UUID        NOT NULL,
  display_name  TEXT        NOT NULL,
  -- ECDH P-256 public key (JWK JSON string) for E2EE
  public_key    TEXT        NOT NULL DEFAULT '',
  joined_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(room_id, user_id)
);

ALTER TABLE malik_room_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members view room members"
  ON malik_room_members FOR SELECT
  USING (
    auth.uid() IN (
      SELECT user_id FROM malik_room_members m WHERE m.room_id = malik_room_members.room_id
    )
  );

CREATE POLICY "Users join rooms"
  ON malik_room_members FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users update own member record"
  ON malik_room_members FOR UPDATE
  USING (auth.uid() = user_id);

-- ── malik_messages ────────────────────────────────────────────
-- Server stores ciphertext + IV ONLY — cannot read messages.
-- ECDH-derived AES-GCM key lives on client devices only.
CREATE TABLE IF NOT EXISTS malik_messages (
  id                BIGSERIAL   PRIMARY KEY,
  room_id           TEXT        NOT NULL REFERENCES malik_rooms(id) ON DELETE CASCADE,
  sender_id         UUID        NOT NULL,
  encrypted_content TEXT        NOT NULL,     -- base64url AES-GCM ciphertext
  iv                TEXT        NOT NULL,     -- base64url 12-byte IV, unique per message
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE malik_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members read messages in their rooms"
  ON malik_messages FOR SELECT
  USING (
    auth.uid() IN (
      SELECT user_id FROM malik_room_members WHERE room_id = malik_messages.room_id
    )
  );

CREATE POLICY "Members send messages to their rooms"
  ON malik_messages FOR INSERT
  WITH CHECK (
    auth.uid() = sender_id AND
    auth.uid() IN (
      SELECT user_id FROM malik_room_members WHERE room_id = malik_messages.room_id
    )
  );

-- ── call_sessions ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS call_sessions (
  id               BIGSERIAL   PRIMARY KEY,
  caller_id        UUID        NOT NULL,
  callee_id        UUID        NOT NULL,
  call_type        TEXT        NOT NULL CHECK (call_type IN ('audio', 'video')),
  status           TEXT        NOT NULL DEFAULT 'initiated'
                               CHECK (status IN ('initiated','accepted','rejected','missed','ended')),
  duration_seconds INTEGER,
  started_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at         TIMESTAMPTZ
);

ALTER TABLE call_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users view own calls"
  ON call_sessions FOR SELECT
  USING (auth.uid() = caller_id OR auth.uid() = callee_id);

CREATE POLICY "Callers create sessions"
  ON call_sessions FOR INSERT
  WITH CHECK (auth.uid() = caller_id);

CREATE POLICY "Participants update sessions"
  ON call_sessions FOR UPDATE
  USING (auth.uid() = caller_id OR auth.uid() = callee_id);

-- ── Performance indexes ───────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_messages_room_created
  ON malik_messages (room_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_members_user_id
  ON malik_room_members (user_id);

CREATE INDEX IF NOT EXISTS idx_members_room_id
  ON malik_room_members (room_id);

CREATE INDEX IF NOT EXISTS idx_calls_caller
  ON call_sessions (caller_id, started_at DESC);

-- ── Enable Realtime for live message delivery ─────────────────
-- (Add tables to the supabase_realtime publication)
ALTER PUBLICATION supabase_realtime ADD TABLE malik_messages;
ALTER PUBLICATION supabase_realtime ADD TABLE malik_room_members;

-- ============================================================
-- Done! Run the SQL above in Supabase SQL Editor.
-- Then copy your Project URL and anon key into Replit Secrets:
--   VITE_SUPABASE_URL       = https://xxxx.supabase.co
--   VITE_SUPABASE_ANON_KEY  = eyJ...
-- ============================================================
