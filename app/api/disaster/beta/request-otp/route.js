import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import DisasterBetaOtp from "@/models/DisasterBetaOtp.js";
import { isFeatureEnabled } from "@/lib/featureFlags.js";
import { isMailerConfigured, sendMail } from "@/lib/mailer.js";
import {
  OTP_RESEND_COOLDOWN_MS,
  OTP_TTL_MS,
  generateOtp,
  getBetaConfig,
  hashOtp,
  isAllowedBetaIdentity,
  normalizeEmail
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
  if (!isMailerConfigured()) {
    return NextResponse.json(
      { error: "SMTP email is not configured on the server (SMTP_USER / SMTP_PASS)." },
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

  // Check 1: exact beta username + whitelisted email
  if (!isAllowedBetaIdentity(username, email, config)) {
    return NextResponse.json(
      { error: "Access denied. Username or email is not whitelisted for Disaster Command beta." },
      { status: 403 }
    );
  }

  await connectDB();

  const existing = await DisasterBetaOtp.findOne({ email });
  const now = Date.now();
  if (existing && now - existing.last_sent_at.getTime() < OTP_RESEND_COOLDOWN_MS) {
    const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - (now - existing.last_sent_at.getTime())) / 1000);
    return NextResponse.json(
      { error: `Please wait ${waitSec}s before requesting another OTP.` },
      { status: 429 }
    );
  }

  const otp = generateOtp();
  const otpHash = hashOtp(otp, email, config.signingSecret);
  const expiresAt = new Date(now + OTP_TTL_MS);

  await DisasterBetaOtp.findOneAndUpdate(
    { email },
    {
      email,
      username,
      otp_hash: otpHash,
      attempts: 0,
      last_sent_at: new Date(now),
      expires_at: expiresAt
    },
    { upsert: true, new: true }
  );

  try {
    await sendMail({
      to: email,
      subject: "BloodBond Disaster Command Beta — One-Time Passcode",
      text: `Your OTP for Disaster Command Central Control (${username}) is ${otp}. It expires in 10 minutes. Do not share this code.`,
      html: `<div style="font-family:sans-serif;line-height:1.5">
        <h2>BloodBond Disaster Command (Beta)</h2>
        <p>Use this one-time passcode to complete Check 2 for <strong>${username}</strong>:</p>
        <p style="font-size:28px;letter-spacing:6px;font-weight:bold;color:#b91c1c">${otp}</p>
        <p>This code expires in 10 minutes. You will also need your dedicated auth key.</p>
      </div>`
    });
  } catch (err) {
    console.error("Disaster beta OTP email failed:", err?.message || err);
    return NextResponse.json(
      { error: "Failed to send OTP email. Check SMTP settings." },
      { status: 502 }
    );
  }

  return NextResponse.json({
    ok: true,
    message: `OTP sent to ${email}. Valid for 10 minutes.`,
    expiresAt: expiresAt.toISOString()
  });
}
