/**
 * Binance Pay Merchant API — order creation service.
 *
 * Docs: https://developers.binance.com/docs/binance-pay/introduction
 *
 * Environment variables (set as Replit Secrets):
 *   BINANCE_PAY_API_KEY    — your Binance Pay Merchant API key (Certificate SN)
 *   BINANCE_PAY_SECRET_KEY — your Binance Pay Merchant Secret Key
 */
import crypto from "node:crypto";
import { logger } from "./logger.js";

const API_BASE = "https://bpay.binanceapi.com";

// ── Types ──────────────────────────────────────────────────────────────────────

export interface BinancePayOrderParams {
  merchantTradeNo: string;   // your unique order ID (max 32 chars, alphanumeric)
  totalFee: string;          // amount as string, e.g. "10.00"
  currency: string;          // e.g. "USDT"
  goodsName: string;         // shown on Binance Pay checkout screen
  goodsDetail?: string;
  buyerEmail?: string;
  returnUrl?: string;        // URL to redirect after payment
  cancelUrl?: string;
}

export interface BinancePayOrder {
  checkoutUrl:     string;   // hosted Binance Pay checkout page — send user here
  universalUrl:    string;   // deep-link into Binance app
  prepayId:        string;   // Binance's internal reference
  merchantTradeNo: string;   // echoes your order ID back
  expireTime:      number;   // Unix ms when the order expires
}

interface BinanceApiResponse {
  status:    string;          // "SUCCESS" | "FAIL"
  code:      string;          // "000000" = ok
  errorMessage?: string;
  data?: {
    prepayId:     string;
    terminalType: string;
    expireTime:   number;
    qrcodeLink:   string;
    qrContent:    string;
    checkoutUrl:  string;
    deeplink:     string;
    universalUrl: string;
  };
}

// ── Signature helper ──────────────────────────────────────────────────────────

function buildSignature(
  timestamp: string,
  nonce: string,
  body: string,
  secretKey: string,
): string {
  const payload = `${timestamp}\n${nonce}\n${body}\n`;
  return crypto
    .createHmac("sha512", secretKey)
    .update(payload)
    .digest("hex")
    .toUpperCase();
}

function randomNonce(length = 32): string {
  return crypto.randomBytes(length).toString("hex").slice(0, length);
}

// ── Main function ─────────────────────────────────────────────────────────────

export async function createBinancePayOrder(
  params: BinancePayOrderParams,
): Promise<BinancePayOrder> {
  const apiKey    = process.env["BINANCE_PAY_API_KEY"]    ?? "";
  const secretKey = process.env["BINANCE_PAY_SECRET_KEY"] ?? "";

  if (!apiKey || !secretKey) {
    throw new Error("BINANCE_PAY_API_KEY and BINANCE_PAY_SECRET_KEY must be set.");
  }

  const timestamp = String(Date.now());
  const nonce     = randomNonce();

  const requestBody = JSON.stringify({
    env:             { terminalType: "WEB" },
    merchantTradeNo: params.merchantTradeNo,
    orderAmount:     params.totalFee,
    currency:        params.currency,
    goods: {
      goodsType:   "02",            // 02 = virtual goods / subscription
      goodsCategory: "Z000",
      referenceGoodsId: params.merchantTradeNo,
      goodsName:    params.goodsName,
      goodsDetail:  params.goodsDetail ?? params.goodsName,
    },
    ...(params.buyerEmail ? { buyer: { buyerEmail: params.buyerEmail } } : {}),
    ...(params.returnUrl  ? { returnUrl:  params.returnUrl  } : {}),
    ...(params.cancelUrl  ? { cancelUrl:  params.cancelUrl  } : {}),
  });

  const signature = buildSignature(timestamp, nonce, requestBody, secretKey);

  const resp = await fetch(`${API_BASE}/binancepay/openapi/v3/order`, {
    method: "POST",
    headers: {
      "Content-Type":               "application/json",
      "BinancePay-Timestamp":       timestamp,
      "BinancePay-Nonce":           nonce,
      "BinancePay-Certificate-SN":  apiKey,
      "BinancePay-Signature":       signature,
    },
    body: requestBody,
  });

  const json = await resp.json() as BinanceApiResponse;

  if (json.status !== "SUCCESS" || json.code !== "000000" || !json.data) {
    logger.error({ code: json.code, msg: json.errorMessage }, "Binance Pay order creation failed");
    throw new Error(json.errorMessage ?? `Binance Pay error: ${json.code}`);
  }

  return {
    checkoutUrl:     json.data.checkoutUrl,
    universalUrl:    json.data.universalUrl,
    prepayId:        json.data.prepayId,
    merchantTradeNo: params.merchantTradeNo,
    expireTime:      json.data.expireTime,
  };
}

// ── Webhook signature verification ────────────────────────────────────────────

export function verifyBinanceWebhook(
  timestamp: string,
  nonce: string,
  body: string,
  receivedSignature: string,
): boolean {
  const secretKey = process.env["BINANCE_PAY_SECRET_KEY"] ?? "";
  if (!secretKey) return false;
  const expected = buildSignature(timestamp, nonce, body, secretKey);
  try {
    return crypto.timingSafeEqual(
      Buffer.from(receivedSignature.toUpperCase()),
      Buffer.from(expected),
    );
  } catch {
    return false;
  }
}

export function binancePayEnabled(): boolean {
  return !!(process.env["BINANCE_PAY_API_KEY"] && process.env["BINANCE_PAY_SECRET_KEY"]);
}
