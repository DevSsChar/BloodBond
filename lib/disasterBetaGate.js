import crypto from "crypto";

export const COOKIE_NAME = "bb_disaster_beta";
export const OTP_TTL_MS = 10 * 60 * 1000;
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
export const MAX_OTP_ATTEMPTS = 5;
export const SESSION_TTL_MS = 2 * 60 * 60 * 1000;

export const DEFAULT_BETA_USERNAME = "bb-beta-1";
export const DEFAULT_BETA_EMAILS = [
  "23it116@charusat.edu.in",
  "23it114@charusat.edu.in"
];

export function getBetaConfig(env = process.env) {
  const rawEmails = env.DISASTER_BETA_EMAILS;
  const emails = rawEmails
    ? rawEmails.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean)
    : [...DEFAULT_BETA_EMAILS];

  return {
    username: (env.DISASTER_BETA_USERNAME || DEFAULT_BETA_USERNAME).trim(),
    emails,
    authKey: env.DISASTER_BETA_AUTH_KEY ? String(env.DISASTER_BETA_AUTH_KEY).trim() : "",
    signingSecret: env.NEXTAUTH_SECRET || env.DISASTER_BETA_AUTH_KEY || ""
  };
}

export function normalizeEmail(email) {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

export function isAllowedBetaIdentity(username, email, config = getBetaConfig()) {
  const u = typeof username === "string" ? username.trim() : "";
  const e = normalizeEmail(email);
  return Boolean(u && e && u === config.username && config.emails.includes(e));
}

export function generateOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

export function hmacSha256Hex(value, secret) {
  return crypto.createHmac("sha256", String(secret)).update(String(value)).digest("hex");
}

export function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// Fail-closed: if DISASTER_BETA_AUTH_KEY is unset, nobody can pass Check 3.
export function verifyAuthKey(providedKey, expectedKey) {
  if (!expectedKey || typeof expectedKey !== "string") return false;
  if (!providedKey || typeof providedKey !== "string") return false;
  return safeEqual(providedKey.trim(), expectedKey.trim());
}

export function hashOtp(otp, email, secret) {
  return hmacSha256Hex(`${normalizeEmail(email)}:${String(otp).trim()}`, secret);
}

export function signAccessToken({ username, email }, secret, ttlMs = SESSION_TTL_MS, nowMs = Date.now()) {
  if (!secret) throw new Error("Signing secret is required");
  const payload = Buffer.from(
    JSON.stringify({ username, email: normalizeEmail(email), exp: nowMs + ttlMs })
  ).toString("base64url");
  const sig = hmacSha256Hex(payload, secret);
  return `${payload}.${sig}`;
}

export function verifyAccessToken(token, secret, nowMs = Date.now()) {
  if (!token || !secret || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = hmacSha256Hex(payload, secret);
  if (!safeEqual(sig, expectedSig)) return null;

  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!data?.username || !data?.email || !data?.exp || data.exp <= nowMs) return null;
    return { username: data.username, email: data.email, exp: data.exp };
  } catch {
    return null;
  }
}
