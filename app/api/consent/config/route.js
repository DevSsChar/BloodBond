import { NextResponse } from "next/server";
import { getFeatureFlags } from "@/lib/featureFlags.js";
import { NOTICE_VERSION } from "@/lib/consentNotices.js";

export const dynamic = "force-dynamic";

// Public: lets the sign-up form and pages know whether consent is switched on.
export async function GET() {
  return NextResponse.json({
    enabled: getFeatureFlags().consentEnabled,
    notice_version: NOTICE_VERSION,
    grievance_email: process.env.GRIEVANCE_EMAIL || null
  });
}
