import { NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import connectDB from "@/db/connectDB.mjs";
import BloodRequest from "@/models/BloodRequest.js";
import BloodBank from "@/models/BloodBank.js";
import EmergencySlip from "@/models/EmergencySlip.js";
import User from "@/models/user.js";

const OBJECT_ID = /^[a-f\d]{24}$/i;

export async function GET(req, { params }) {
  try {
    const { id } = await params;
    if (!OBJECT_ID.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    await connectDB();
    const userId = token.userId || token.sub;
    const user = await User.findById(userId);
    if (!user || user.role !== "bloodbank_admin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const request = await BloodRequest.findById(id).select("bloodbank_id slip_id");
    if (!request?.slip_id) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const bank = await BloodBank.findOne({ _id: request.bloodbank_id, user_id: userId });
    if (!bank) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const slip = await EmergencySlip.findById(request.slip_id);
    if (!slip) return NextResponse.json({ error: "Not found" }, { status: 404 });

    return new Response(slip.image, {
      headers: {
        "Content-Type": slip.mime,
        "Content-Length": String(slip.image.length),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline"
      }
    });
  } catch (error) {
    console.error("slip fetch error:", error);
    return NextResponse.json({ error: "Could not load slip" }, { status: 500 });
  }
}
