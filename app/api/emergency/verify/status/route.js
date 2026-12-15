import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import { loadVerification } from "@/lib/emergencyVerification.js";
import { maskMobile } from "@/lib/slipSchema.js";
import { cooldownLeft } from "@/lib/abuseGuard.js";

export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);
    await connectDB();
    const verification = await loadVerification(searchParams.get("id"), searchParams.get("secret"));
    if (!verification) {
      return NextResponse.json({ status: "expired" });
    }
    if (verification.status === "mismatch") {
      const retryAfterSeconds = await cooldownLeft([`ip:${verification.start_ip}`, `tg:${verification.telegram_user_id}`]);
      return NextResponse.json({ status: "mismatch", retryAfterSeconds });
    }
    return NextResponse.json({
      status: verification.status,
      maskedMobile: verification.status === "pending" ? null : maskMobile(verification.verified_mobile)
    });
  } catch (error) {
    console.error("verify status error:", error);
    return NextResponse.json({ error: "Could not check verification" }, { status: 500 });
  }
}
