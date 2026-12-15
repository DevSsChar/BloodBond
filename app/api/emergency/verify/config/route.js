import { NextResponse } from "next/server";
import { getFeatureFlags } from "@/lib/featureFlags.js";

export async function GET() {
  return NextResponse.json({ enabled: getFeatureFlags().emergencyVerificationEnabled });
}
