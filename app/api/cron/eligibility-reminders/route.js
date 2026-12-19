import { NextResponse } from "next/server";
import { getFeatureFlags } from "@/lib/featureFlags.js";
import { runEligibilityReminders } from "@/lib/eligibilityReminders.js";

function isAuthorizedCron(req) {
  const header = req.headers.get("x-cron-secret");
  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  return (
    Boolean(process.env.CRON_SECRET) &&
    (header === process.env.CRON_SECRET || bearer === process.env.CRON_SECRET)
  );
}

export async function GET(req) {
  return POST(req);
}

export async function POST(req) {
  try {
    if (!isAuthorizedCron(req)) {
      return NextResponse.json({ error: "Unauthorized cron invocation" }, { status: 401 });
    }
    if (!getFeatureFlags().eligibilityCheckerEnabled) {
      return NextResponse.json({ ok: true, skipped: "eligibility checker is off" });
    }
    return NextResponse.json({ ok: true, ...(await runEligibilityReminders()) });
  } catch (error) {
    console.error("eligibility-reminders cron error:", error);
    return NextResponse.json({ error: "Cron failed" }, { status: 500 });
  }
}
