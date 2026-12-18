import { NextResponse } from "next/server";
import { getFeatureFlags } from "@/lib/featureFlags.js";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ enabled: getFeatureFlags().nearExpiryExchangeEnabled });
}
