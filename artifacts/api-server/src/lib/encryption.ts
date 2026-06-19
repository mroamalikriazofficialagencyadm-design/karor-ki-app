/**
 * AES-256-GCM encryption for sensitive admin data (payout method details).
 * Key is derived from SESSION_SECRET using scrypt (PBKDF).
 *
 * Encrypted format stored in DB: "<iv_hex>:<tag_hex>:<ciphertext_hex>"
 */
import {
  createCipheriv, createDecipheriv, randomBytes, scryptSync,
} from "crypto";

const ALG     = "aes-256-gcm";
const IV_LEN  = 16;
const KEY_LEN = 32;
const SALT    = "karor-admin-wallet-v1"; // fixed, non-secret, domain-specific salt

function getDerivedKey(): Buffer {
  const secret = process.env["SESSION_SECRET"];
  if (!secret) throw new Error("SESSION_SECRET is not configured — cannot encrypt/decrypt payout data.");
  return scryptSync(secret, SALT, KEY_LEN) as Buffer;
}

/** Encrypts plaintext string → storable "<iv>:<tag>:<ciphertext>" hex string. */
export function encrypt(plaintext: string): string {
  const key = getDerivedKey();
  const iv  = randomBytes(IV_LEN);
  const cipher = createCipheriv(ALG, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

/** Decrypts a stored "<iv>:<tag>:<ciphertext>" hex string back to plaintext. */
export function decrypt(encoded: string): string {
  const key = getDerivedKey();
  const parts = encoded.split(":");
  if (parts.length !== 3) throw new Error("Invalid encrypted data format.");
  const [ivHex, tagHex, ctHex] = parts as [string, string, string];
  const iv         = Buffer.from(ivHex, "hex");
  const tag        = Buffer.from(tagHex, "hex");
  const ciphertext = Buffer.from(ctHex,  "hex");
  const decipher   = createDecipheriv(ALG, key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}
