import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import BloodBank from "@/models/BloodBank.js";
import InAppNotification from "@/models/InAppNotification.js";
import { isFeatureEnabled } from "@/lib/featureFlags.js";

// GET - Flag-driven seasonal prompt asking apheresis-capable banks to build their platelet donor list.
export async function GET(req) {
  try {
    const authHeader = req.headers.get("authorization");
    const secret = process.env.CRON_SECRET;
    if (secret && authHeader !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!isFeatureEnabled("plateletSurgeEnabled")) {
      return NextResponse.json({ skipped: true, reason: "platelet_surge_disabled" });
    }

    const { searchParams } = new URL(req.url);
    const force = searchParams.get("force") === "true";
    const flagActive = String(process.env.PLATELET_SEASON_PROMPT_ACTIVE || "").toLowerCase() === "true";

    if (!force && !flagActive) {
      return NextResponse.json({ skipped: true, reason: "season_flag_inactive" });
    }

    await connectDB();
    const banks = await BloodBank.find({ has_apheresis_machine: true }).select("user_id name");
    const now = new Date();
    let notified = 0;

    for (const bank of banks) {
      await InAppNotification.create({
        user_id: bank.user_id,
        type: "platelet_season_prompt",
        title: "Build your platelet donor list",
        message:
          "Platelet Surge Mode is active. Tag willing O+, B+ and A+ donors as apheresis-ready after a screening visit and verify your kit stock.",
        send_date: now,
        metadata: { bloodbankId: bank._id }
      });
      notified += 1;
    }

    return NextResponse.json({ success: true, notified });
  } catch (error) {
    console.error("Error running platelet season prompt cron:", error);
    return NextResponse.json({ error: "Failed to run platelet season prompt" }, { status: 500 });
  }
}
