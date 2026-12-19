import { NextResponse } from "next/server";
import { getFeatureFlags } from "@/lib/featureFlags.js";

export const dynamic = "force-dynamic";

// Public: lets the navbar and the checker page know whether the feature is on.
export async function GET() {
  return NextResponse.json({ enabled: getFeatureFlags().eligibilityCheckerEnabled });
}
