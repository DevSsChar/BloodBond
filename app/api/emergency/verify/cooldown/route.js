import { NextResponse } from "next/server";
import { clientIp, cooldownLeft } from "@/lib/abuseGuard.js";

// Lets the page show an active mismatch cooldown even after a reload.
export async function GET(req) {
  return NextResponse.json({ retryAfterSeconds: await cooldownLeft([`ip:${clientIp(req)}`]) });
}
