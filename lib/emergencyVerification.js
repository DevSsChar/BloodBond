import crypto from "crypto";
import PhoneVerification from "@/models/PhoneVerification.js";

export const VERIFICATION_TTL_MS = 10 * 60 * 1000;
export const MAX_OCR_ATTEMPTS = 3;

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
  if (!doc || doc.expires_at <= new Date()) return null;
  if (!safeEqualHex(doc.secret_hash, hashSecret(secret))) return null;
  return doc;
}

// Small in-memory limiter, enough for a POC. Per-instance on serverless.
const hits = new Map();
export function rateLimit(key, limit, windowMs) {
  const now = Date.now();
  const recent = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}

export function clientIp(req) {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}
