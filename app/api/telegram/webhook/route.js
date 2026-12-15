import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import { getFeatureFlags } from "@/lib/featureFlags.js";
import { verifyWebhookSecret } from "@/lib/telegramBot.js";
import { handleTelegramUpdate } from "@/lib/telegramWebhook.js";

export async function POST(req) {
  try {
    if (!verifyWebhookSecret(req.headers.get("x-telegram-bot-api-secret-token"))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const flags = getFeatureFlags();
    if (!flags.stockNudgesEnabled && !flags.emergencyVerificationEnabled) {
      return NextResponse.json({ ok: true, skipped: true });
    }
    await connectDB();
    const update = await req.json();
    await handleTelegramUpdate(update);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("telegram webhook", error);
    return NextResponse.json({ ok: true });
  }
}
