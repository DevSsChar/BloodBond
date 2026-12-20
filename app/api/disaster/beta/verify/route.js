import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import DisasterBetaOtp from "@/models/DisasterBetaOtp.js";
import { isFeatureEnabled } from "@/lib/featureFlags.js";
import {
  COOKIE_NAME,
  MAX_OTP_ATTEMPTS,
  SESSION_TTL_MS,
  getBetaConfig,
  hashOtp,
  isAllowedBetaIdentity,
  normalizeEmail,
  safeEqual,
  signAccessToken,
  verifyAuthKey
} from "@/lib/disasterBetaGate.js";

export const dynamic = "force-dynamic";

export async function POST(req) {
  if (!isFeatureEnabled("disasterCommandEnabled")) {
    return NextResponse.json({ error: "Disaster Command beta feature is disabled." }, { status: 403 });
  }

  const config = getBetaConfig();
  if (!config.authKey || !config.signingSecret) {
    return NextResponse.json(
      { error: "Server missing DISASTER_BETA_AUTH_KEY configuration." },
      { status: 503 }
    );
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const username = typeof body?.username === "string" ? body.username.trim() : "";
  const email = normalizeEmail(body?.email);
  const otp = typeof body?.otp === "string" ? body.otp.trim() : "";
  const authKey = typeof body?.authKey === "string" ? body.authKey.trim() : "";

  // Check 1: Username + whitelisted email
  if (!isAllowedBetaIdentity(username, email, config)) {
    return NextResponse.json(
      { error: "Check 1 failed: username or email is not whitelisted." },
      { status: 403 }
    );
  }

  await connectDB();

  // Check 2: Valid, non-expired, attempt-limited email OTP
  const record = await DisasterBetaOtp.findOne({ email });
  if (!record || record.expires_at.getTime() <= Date.now()) {
    return NextResponse.json(
      { error: "Check 2 failed: OTP missing or expired. Request a new OTP." },
      { status: 401 }
    );
  }
  if (record.attempts >= MAX_OTP_ATTEMPTS) {
    await DisasterBetaOtp.deleteOne({ _id: record._id });
    return NextResponse.json(
      { error: "Check 2 failed: too many attempts. Request a new OTP." },
      { status: 429 }
    );
  }

  const providedHash = hashOtp(otp, email, config.signingSecret);
  if (!safeEqual(providedHash, record.otp_hash)) {
    await DisasterBetaOtp.updateOne({ _id: record._id }, { $inc: { attempts: 1 } });
    return NextResponse.json(
      { error: "Check 2 failed: invalid OTP." },
      { status: 401 }
    );
  }

  // Check 3: Dedicated beta central-control auth key (constant-time compare)
  if (!verifyAuthKey(authKey, config.authKey)) {
    return NextResponse.json(
      { error: "Check 3 failed: invalid auth key." },
      { status: 403 }
    );
  }

  // All 3 checks passed — consume OTP and issue signed HttpOnly session cookie
  await DisasterBetaOtp.deleteOne({ _id: record._id });
  const token = signAccessToken({ username, email }, config.signingSecret, SESSION_TTL_MS);

  const res = NextResponse.json({
    ok: true,
    authorized: true,
    username,
    email,
    expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString()
  });

  res.cookies.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000)
  });

  return res;
}
