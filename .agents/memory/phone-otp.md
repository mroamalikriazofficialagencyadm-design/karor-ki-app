---
name: Phone OTP architecture
description: Server-side OTP flow (WhatsApp→SMS) replacing Firebase phone auth
---

Phone OTP is entirely server-side — no Firebase dependency.

**Flow:** `POST /api/otp/send` → tries WhatsApp (Meta Cloud API) → falls back to MSG91 SMS → returns `{ channel }` → frontend shows WhatsApp/SMS pill → `POST /api/otp/verify` → returns HMAC-signed token → client calls `POST /api/auth/mark-verified` with Bearer token.

**Token format:** `base64url(payload).hmac-sha256` (2-part, not 3-part JWT). Server detects 2-part tokens as OTP tokens in `auth-verify.ts:verifyOtpToken`.

**Why:** Firebase phone auth required client-side reCAPTCHA + VITE_FIREBASE_* secrets. Server-side gives full control over WhatsApp first delivery, custom SMS sender ID, rate limiting, and brute-force protection.

**Key files:** `lib/otp-store.ts`, `lib/whatsapp-otp.ts`, `lib/sms-otp.ts`, `routes/otp.ts`, `lib/auth-verify.ts`.

**Rate limits:** 3 sends/phone/hour, 5 verify attempts/code, 10-min code TTL.

**Required secrets:** WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_ACCESS_TOKEN (optional), MSG91_AUTH_KEY, MSG91_TEMPLATE_ID, MSG91_SENDER_ID (optional, default "KAROR").
