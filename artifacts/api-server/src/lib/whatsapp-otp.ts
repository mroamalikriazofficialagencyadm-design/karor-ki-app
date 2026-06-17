/**
 * WhatsApp OTP — Meta Cloud API sender.
 *
 * Sends a 6-digit OTP via an approved WhatsApp Business message template.
 * Messages arrive from your Official Business Account (OBA) and display
 * the green verified tick once Meta approves your business verification.
 *
 * Required Replit Secrets:
 *   WHATSAPP_PHONE_NUMBER_ID  — from Meta Developer Portal → WhatsApp → API Setup
 *   WHATSAPP_ACCESS_TOKEN     — permanent system-user token (or temp token for testing)
 *
 * Optional Replit Secrets:
 *   WHATSAPP_TEMPLATE_NAME    — template name (default: "otp_verification")
 *   WHATSAPP_TEMPLATE_LANG    — BCP-47 language code (default: "en")
 *
 * Template setup (one-time, in Meta Business Manager):
 *   1. Go to Business Settings → WhatsApp → Message Templates → Create Template
 *   2. Category: Authentication | Name: otp_verification
 *   3. Body text example: "Your {{1}} verification code is {{2}}. Valid for 10 minutes."
 *      (Or use Meta's pre-built "otp_authentication" authentication template)
 *   4. Submit for review (usually approved in minutes for auth templates)
 */

const PHONE_ID  = process.env["WHATSAPP_PHONE_NUMBER_ID"] ?? "";
const TOKEN     = process.env["WHATSAPP_ACCESS_TOKEN"]    ?? "";
const TEMPLATE  = process.env["WHATSAPP_TEMPLATE_NAME"]   ?? "otp_verification";
const LANG      = process.env["WHATSAPP_TEMPLATE_LANG"]   ?? "en";

export function isWhatsAppConfigured(): boolean {
  return Boolean(PHONE_ID && TOKEN);
}

/**
 * Sends the OTP code via WhatsApp template message.
 * The first body parameter is the app/brand name, the second is the OTP code.
 * Adjust the parameters array if your template has a different variable order.
 */
export async function sendWhatsAppOtp(phone: string, code: string): Promise<void> {
  if (!PHONE_ID || !TOKEN) throw new Error("WhatsApp not configured — set WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_ACCESS_TOKEN");

  const url = `https://graph.facebook.com/v19.0/${PHONE_ID}/messages`;

  const body = {
    messaging_product: "whatsapp",
    to: phone,
    type: "template",
    template: {
      name: TEMPLATE,
      language: { code: LANG },
      components: [
        {
          type: "body",
          parameters: [
            { type: "text", text: code },
          ],
        },
      ],
    },
  };

  const r = await fetch(url, {
    method:  "POST",
    headers: {
      "Content-Type":  "application/json",
      "Authorization": `Bearer ${TOKEN}`,
    },
    body: JSON.stringify(body),
  });

  if (!r.ok) {
    const detail = await r.json().catch(() => ({ error: { message: r.statusText } })) as {
      error?: { message?: string; code?: number };
    };
    const msg = detail?.error?.message ?? r.statusText;
    throw new Error(`WhatsApp API error ${r.status}: ${msg}`);
  }
}
