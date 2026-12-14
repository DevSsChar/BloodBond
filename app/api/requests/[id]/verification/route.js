import { NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import connectDB from "@/db/connectDB.mjs";
import BloodRequest from "@/models/BloodRequest.js";
import BloodBank from "@/models/BloodBank.js";
import User from "@/models/user.js";

const OBJECT_ID = /^[a-f\d]{24}$/i;
const STATUSES = ["unverified", "call_verified", "failed"];

// The bank records the outcome of its call to the doctor/hospital.
export async function PATCH(req, { params }) {
  try {
    const { id } = await params;
    if (!OBJECT_ID.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { status } = await req.json();
    if (!STATUSES.includes(status)) {
      return NextResponse.json({ error: "Invalid verification status" }, { status: 400 });
    }

    await connectDB();
    const userId = token.userId || token.sub;
    const user = await User.findById(userId);
    if (!user || user.role !== "bloodbank_admin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const request = await BloodRequest.findById(id).select("bloodbank_id slip_id status");
    if (!request?.slip_id) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const bank = await BloodBank.findOne({ _id: request.bloodbank_id, user_id: userId });
    if (!bank) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    if (request.status === "accepted") {
      return NextResponse.json(
        { error: "This request is already accepted, so its verification can no longer be changed" },
        { status: 409 }
      );
    }

    await BloodRequest.updateOne({ _id: id }, { bb_verification_status: status });
    return NextResponse.json({ ok: true, bb_verification_status: status });
  } catch (error) {
    console.error("verification status error:", error);
    return NextResponse.json({ error: "Could not update verification" }, { status: 500 });
  }
}
