import { NextResponse } from "next/server";
import { setWebhook } from "@/lib/telegramBot.js";

export async function GET(req) {
  const secret = req.headers.get("x-cron-secret");
  if (!process.env.CRON_SECRET || secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = process.env.TELEGRAM_WEBHOOK_URL
    || (process.env.NEXTAUTH_URL && !process.env.NEXTAUTH_URL.includes("localhost")
      ? `${process.env.NEXTAUTH_URL.replace(/\/$/, "")}/api/telegram/webhook`
      : null);
  const token = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!url || !token) {
    return NextResponse.json({ error: "TELEGRAM_WEBHOOK_URL and TELEGRAM_WEBHOOK_SECRET required" }, { status: 400 });
  }
  const result = await setWebhook(url, token);
  return NextResponse.json({ ok: true, result });
}
