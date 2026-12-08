import crypto from "crypto";
import bcrypt from "bcrypt";
import { NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import connectDB from "@/db/connectDB.mjs";
import BloodBank from "@/models/BloodBank.js";
import { BLOOD_TYPES, formatAge, freshnessTier } from "@/lib/stockFreshness.js";
import { getAttestationsForBank } from "@/lib/bloodbankStock.js";
import { forceUnlinkBloodBankTelegram } from "@/lib/telegramLink.js";

async function bankForRequest(req) {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  if (!token) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const userId = token.userId || token.sub;
  const bloodBank = await BloodBank.findOne({ user_id: userId });
  if (!bloodBank) {
    return { error: NextResponse.json({ error: "Blood bank profile not found" }, { status: 404 }) };
  }
  return { bloodBank };
}

export async function GET(req) {
  try {
    await connectDB();
    const { bloodBank, error } = await bankForRequest(req);
    if (error) return error;
    const att = await getAttestationsForBank(bloodBank._id);
    const attestations = BLOOD_TYPES.map((blood_type) => ({
      blood_type,
      units_reported: att[blood_type]?.units_reported ?? 0,
      last_verified_at: att[blood_type]?.last_verified_at ?? null,
      freshness_tier: freshnessTier(att[blood_type]?.last_verified_at),
      age_label: formatAge(att[blood_type]?.last_verified_at)
    }));
    return NextResponse.json({
      hasKey: Boolean(bloodBank.telegram_auth_key_hash),
      prefix: bloodBank.telegram_auth_key_prefix,
      linkedCount: bloodBank.telegram_chat_ids?.length || 0,
      otpActive: Boolean(
        bloodBank.telegram_otp_hash &&
          bloodBank.telegram_otp_expires_at &&
          bloodBank.telegram_otp_expires_at > new Date()
      ),
      otpExpiresAt: bloodBank.telegram_otp_expires_at,
      botUsername: process.env.TELEGRAM_BOT_USERNAME || "bloodbondbot",
      attestations
    });
  } catch (error) {
    console.error("telegram GET", error);
    return NextResponse.json({ error: "Failed to load Telegram status" }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    await connectDB();
    const { bloodBank, error } = await bankForRequest(req);
    if (error) return error;
    const { action } = await req.json();

    if (action === "generate_key") {
      const rotating = Boolean(bloodBank.telegram_auth_key_hash);
      await forceUnlinkBloodBankTelegram(
        bloodBank,
        rotating
          ? "The blood bank auth key was rotated. This chat is unlinked. Send the new key from the dashboard, then the OTP."
          : null
      );
      const secret = crypto.randomBytes(16).toString("hex");
      const prefix = secret.slice(0, 8);
      const key = `bb_${secret}`;
      bloodBank.telegram_auth_key_hash = await bcrypt.hash(key, 10);
      bloodBank.telegram_auth_key_prefix = prefix;
      bloodBank.telegram_otp_hash = null;
      bloodBank.telegram_otp_expires_at = null;
      bloodBank.telegram_otp_attempts = 0;
      await bloodBank.save();
      return NextResponse.json({
        key,
        prefix,
        unlinked: rotating,
        message: rotating
          ? "Old key is dead. Linked chats must reauthenticate with this key and a new OTP."
          : "Save this key now. It will not be shown again."
      });
    }

    if (action === "mint_otp") {
      if (!bloodBank.telegram_auth_key_hash) {
        return NextResponse.json({ error: "Generate an auth key first" }, { status: 400 });
      }
      const otp = String(crypto.randomInt(100000, 1000000));
      bloodBank.telegram_otp_hash = await bcrypt.hash(otp, 10);
      bloodBank.telegram_otp_expires_at = new Date(Date.now() + 10 * 60 * 1000);
      bloodBank.telegram_otp_attempts = 0;
      await bloodBank.save();
      return NextResponse.json({
        otp,
        expiresAt: bloodBank.telegram_otp_expires_at
      });
    }

    if (action === "revoke") {
      await forceUnlinkBloodBankTelegram(
        bloodBank,
        "Telegram access was revoked. This chat is unlinked. Generate a new key on the dashboard to reconnect."
      );
      bloodBank.telegram_auth_key_hash = null;
      bloodBank.telegram_auth_key_prefix = null;
      bloodBank.telegram_otp_hash = null;
      bloodBank.telegram_otp_expires_at = null;
      bloodBank.telegram_otp_attempts = 0;
      await bloodBank.save();
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (error) {
    console.error("telegram POST", error);
    return NextResponse.json({ error: "Failed to update Telegram settings" }, { status: 500 });
  }
}
