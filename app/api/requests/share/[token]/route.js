import crypto from "node:crypto";
import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import BloodRequest from "@/models/BloodRequest.js";
import "@/models/Doner.js";
import { rateLimited } from "@/lib/abuseGuard.js";
import { buildTrackingProjection } from "@/lib/requestTracking.js";

function hashToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

export async function GET(req, { params }) {
  try {
    const { token } = await params;
    if (!token || token.length < 16 || token.length > 128) {
      return NextResponse.json({ error: "Share link is invalid or expired" }, { status: 404 });
    }

    await connectDB();
    const wait = await rateLimited(req, "share-track", 60, 60 * 60 * 1000);
    if (wait) {
      return NextResponse.json(
        { error: `Too many requests. Please try again in ${wait} seconds.` },
        { status: 429 }
      );
    }

    const request = await BloodRequest.findOne({
      share_token_hash: hashToken(token),
      share_token_revoked_at: null,
      $or: [
        { share_token_expires_at: null },
        { share_token_expires_at: { $gt: new Date() } }
      ]
    })
      .select("-slip_data -slip_flags -slip_id -verification_id -requester_verified_mobile")
      .populate("bloodbank_id", "name address contact_number")
      .populate({ path: "replacement_donor_id", select: "blood_type" });

    if (!request) {
      return NextResponse.json({ error: "Share link is invalid or expired" }, { status: 404 });
    }

    const lang = new URL(req.url).searchParams.get("lang");
    // Always masked: share links never expose patient, requester, slip, or donor PII.
    const projection = buildTrackingProjection(request, { lang, maskPii: true });
    return NextResponse.json(
      { request: projection },
      { status: 200, headers: { "Cache-Control": "private, max-age=15" } }
    );
  } catch (error) {
    console.error("share GET error:", error);
    return NextResponse.json({ error: "Could not load shared request" }, { status: 500 });
  }
}
