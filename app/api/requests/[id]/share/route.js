import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import connectDB from "@/db/connectDB.mjs";
import BloodRequest from "@/models/BloodRequest.js";
import BloodBank from "@/models/BloodBank.js";
import User from "@/models/user.js";

const OBJECT_ID = /^[a-f\d]{24}$/i;
const SHARE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function hashShareToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

async function authorizeOwnerOrBank(req, id) {
  if (!OBJECT_ID.test(id)) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  if (!token) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };

  await connectDB();
  const userId = String(token.userId || token.sub);
  const user = await User.findById(userId);
  if (!user) return { error: NextResponse.json({ error: "User not found" }, { status: 404 }) };

  const request = await BloodRequest.findById(id).select("requested_by_user requested_by_hospital emergency_requester_email bloodbank_id status");
  if (!request) return { error: NextResponse.json({ error: "Request not found" }, { status: 404 }) };

  const isOwner =
    String(request.requested_by_user || "") === userId ||
    String(request.requested_by_hospital || "") === userId ||
    (request.emergency_requester_email && request.emergency_requester_email.toLowerCase() === user.email?.toLowerCase());

  let isBank = false;
  if (user.role === "bloodbank_admin") {
    isBank = Boolean(await BloodBank.exists({ _id: request.bloodbank_id, user_id: userId }));
  }

  if (!isOwner && !isBank) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { request };
}

export async function POST(req, { params }) {
  try {
    const { id } = await params;
    const auth = await authorizeOwnerOrBank(req, id);
    if (auth.error) return auth.error;

    const rawToken = crypto.randomBytes(24).toString("base64url");
    const expiresAt = new Date(Date.now() + SHARE_TTL_MS);

    await BloodRequest.updateOne(
      { _id: id },
      {
        $set: {
          share_token_hash: hashShareToken(rawToken),
          share_token_expires_at: expiresAt,
          share_token_revoked_at: null
        }
      }
    );

    const origin = new URL(req.url).origin;
    console.info("[tracking.share_created]", { requestId: id });
    return NextResponse.json({
      share_url: `${origin}/track-request/share/${rawToken}`,
      share_path: `/track-request/share/${rawToken}`,
      expires_at: expiresAt.toISOString()
    });
  } catch (error) {
    console.error("share POST error:", error);
    return NextResponse.json({ error: "Could not create share link" }, { status: 500 });
  }
}

export async function DELETE(req, { params }) {
  try {
    const { id } = await params;
    const auth = await authorizeOwnerOrBank(req, id);
    if (auth.error) return auth.error;

    await BloodRequest.updateOne({ _id: id }, { $set: { share_token_revoked_at: new Date() } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("share DELETE error:", error);
    return NextResponse.json({ error: "Could not revoke share link" }, { status: 500 });
  }
}
