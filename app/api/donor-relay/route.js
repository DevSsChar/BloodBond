import { NextResponse } from "next/server";
import { authenticateRole } from "@/lib/roleAuth.js";
import { getFeatureFlags } from "@/lib/featureFlags.js";
import { rateLimited } from "@/lib/abuseGuard.js";
import { relayMessage, sentMessages } from "@/lib/donorRelay.js";

export const dynamic = "force-dynamic";

const off = () => NextResponse.json({ error: "Not found" }, { status: 404 });

// Families and hospitals only. Banks already see the donor and use their own channels.
const ROLES = ["user", "hospital"];

export async function GET(req) {
  if (!getFeatureFlags().donorMaskingEnabled) return off();
  const auth = await authenticateRole(req, ROLES);
  if (!auth.success) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const requestId = new URL(req.url).searchParams.get("requestId");
  const messages = await sentMessages({ user: auth.user, requestId });
  if (!messages) return NextResponse.json({ error: "Request not found" }, { status: 404 });
  return NextResponse.json({ messages });
}

export async function POST(req) {
  if (!getFeatureFlags().donorMaskingEnabled) return off();
  const auth = await authenticateRole(req, ROLES);
  if (!auth.success) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const wait = await rateLimited(req, "donor-relay", 20, 60 * 60 * 1000);
  if (wait) {
    return NextResponse.json({ error: `Too many messages. Try again in ${wait} seconds.` }, { status: 429 });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  if (body === null || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some((k) => k !== "requestId" && k !== "text")) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  try {
    const out = await relayMessage({ user: auth.user, requestId: body.requestId, text: body.text });
    if (!out.ok) return NextResponse.json({ error: out.error }, { status: out.status });
    return NextResponse.json({ message: out.message }, { status: 201 });
  } catch (err) {
    // The message text is never logged, only the error.
    console.error("donor relay failed:", err.message);
    return NextResponse.json({ error: "Could not send the message. Please try again." }, { status: 500 });
  }
}
