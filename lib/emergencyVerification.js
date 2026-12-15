import crypto from "crypto";
import PhoneVerification from "@/models/PhoneVerification.js";

export const VERIFICATION_TTL_MS = 10 * 60 * 1000;
export const MAX_VOICE_ATTEMPTS = 5;
export const MISMATCH_COOLDOWN_MS = 2 * 60 * 1000;

export function newSecret() {
  return crypto.randomBytes(16).toString("hex");
}

export function hashSecret(secret) {
  return crypto.createHash("sha256").update(String(secret)).digest("hex");
}

function safeEqualHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

const OBJECT_ID = /^[a-f\d]{24}$/i;

/** Loads a verification only if id + secret match and it has not expired. */
export async function loadVerification(id, secret) {
  if (!id || !secret || !OBJECT_ID.test(String(id))) return null;
  const doc = await PhoneVerification.findById(id);
  // Records from before expected_mobile existed cannot be matched or saved: treat them as expired.
  if (!doc || !doc.expected_mobile || doc.expires_at <= new Date()) return null;
  if (!safeEqualHex(doc.secret_hash, hashSecret(secret))) return null;
  return doc;
}
