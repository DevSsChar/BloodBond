import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import PhoneVerification from "@/models/PhoneVerification.js";
import { getFeatureFlags } from "@/lib/featureFlags.js";
import { hashSecret, newSecret, VERIFICATION_TTL_MS } from "@/lib/emergencyVerification.js";
import { clientIp, cooldownLeft, rateLimited } from "@/lib/abuseGuard.js";
import { normalizeIndianMobile } from "@/lib/validators.js";

export async function POST(req) {
  try {
    if (!getFeatureFlags().emergencyVerificationEnabled) {
      return NextResponse.json({ error: "Verification is not enabled" }, { status: 404 });
    }
    const botUsername = process.env.TELEGRAM_BOT_USERNAME;
    if (!botUsername) {
      return NextResponse.json({ error: "Verification is not configured" }, { status: 503 });
    }
    if (await rateLimited(req, "verify", 5, 10 * 60 * 1000)) {
      return NextResponse.json({ error: "Too many requests. Please try again later." }, { status: 429 });
    }

    const body = await req.json().catch(() => ({}));
    const expectedMobile = normalizeIndianMobile(body?.mobile);
    if (!expectedMobile) {
      return NextResponse.json({ error: "Enter a valid 10-digit Indian mobile number first" }, { status: 400 });
    }

    const ip = clientIp(req);
    const retryAfterSeconds = await cooldownLeft([`ip:${ip}`]);
    if (retryAfterSeconds > 0) {
      return NextResponse.json(
        { error: "That number did not match. Please wait before trying again.", retryAfterSeconds },
        { status: 429 }
      );
    }

    await connectDB();
    const secret = newSecret();
    const verification = await PhoneVerification.create({
      secret_hash: hashSecret(secret),
      expected_mobile: expectedMobile,
      start_ip: ip,
      expires_at: new Date(Date.now() + VERIFICATION_TTL_MS)
    });

    return NextResponse.json({
      verificationId: verification._id.toString(),
      secret,
      deepLink: `https://t.me/${botUsername.replace(/^@/, "")}?start=rv_${verification._id}_${secret}`,
      expiresInSeconds: VERIFICATION_TTL_MS / 1000
    });
  } catch (error) {
    console.error("verify start error:", error);
    return NextResponse.json({ error: "Could not start verification" }, { status: 500 });
  }
}
