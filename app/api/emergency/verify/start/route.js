import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import PhoneVerification from "@/models/PhoneVerification.js";
import { getFeatureFlags } from "@/lib/featureFlags.js";
import { clientIp, hashSecret, newSecret, rateLimit, VERIFICATION_TTL_MS } from "@/lib/emergencyVerification.js";

export async function POST(req) {
  try {
    if (!getFeatureFlags().emergencyVerificationEnabled) {
      return NextResponse.json({ error: "Verification is not enabled" }, { status: 404 });
    }
    const botUsername = process.env.TELEGRAM_BOT_USERNAME;
    if (!botUsername) {
      return NextResponse.json({ error: "Verification is not configured" }, { status: 503 });
    }
    if (!rateLimit(`verify:${clientIp(req)}`, 10, 10 * 60 * 1000)) {
      return NextResponse.json({ error: "Too many attempts. Please wait a few minutes." }, { status: 429 });
    }

    await connectDB();
    const secret = newSecret();
    const verification = await PhoneVerification.create({
      secret_hash: hashSecret(secret),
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
