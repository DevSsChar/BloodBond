import { NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import connectDB from "@/db/connectDB.mjs";
import BloodRequest from "@/models/BloodRequest.js";
import BloodBank from "@/models/BloodBank.js";
import User from "@/models/user.js";
import { buildTrackingProjection } from "@/lib/requestTracking.js";
import { notifyRequestChange } from "@/lib/requestNotifier.js";

const OBJECT_ID = /^[a-f\d]{24}$/i;
const OWNERS = ["family", "bank", "none"];

export async function PATCH(req, { params }) {
  try {
    const { id } = await params;
    if (!OBJECT_ID.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    await connectDB();
    const userId = token.userId || token.sub;
    const user = await User.findById(userId);
    if (!user || user.role !== "bloodbank_admin") {
      return NextResponse.json({ error: "Only blood bank administrators can update tracking" }, { status: 403 });
    }

    const request = await BloodRequest.findById(id).populate("bloodbank_id", "name address contact_number");
    if (!request) return NextResponse.json({ error: "Request not found" }, { status: 404 });

    const bankId = request.bloodbank_id?._id || request.bloodbank_id;
    const bank = await BloodBank.findOne({ _id: bankId, user_id: userId });
    if (!bank) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    if (request.status === "accepted" || request.status === "rejected") {
      return NextResponse.json({ error: "Completed or declined requests can no longer be updated" }, { status: 409 });
    }

    const body = await req.json();
    const update = { tracking_updated_at: new Date() };

    if (body.tracking_step !== undefined && body.tracking_step !== null) {
      const step = Number(body.tracking_step);
      if (!Number.isInteger(step) || step < 1 || step > 5) {
        return NextResponse.json({ error: "tracking_step must be an integer between 1 and 5" }, { status: 400 });
      }
      update.tracking_step = step;
    }

    if (body.next_action_owner !== undefined) {
      if (body.next_action_owner !== null && !OWNERS.includes(body.next_action_owner)) {
        return NextResponse.json({ error: "Invalid next_action_owner" }, { status: 400 });
      }
      update.next_action_owner = body.next_action_owner;
    }

    if (body.next_action_text !== undefined) {
      const text = body.next_action_text === null ? null : String(body.next_action_text).trim().slice(0, 240);
      update.next_action_text = text || null;
    }

    if (body.next_action_due_at !== undefined) {
      if (body.next_action_due_at === null || body.next_action_due_at === "") {
        update.next_action_due_at = null;
      } else {
        const d = new Date(body.next_action_due_at);
        if (Number.isNaN(d.getTime())) {
          return NextResponse.json({ error: "Invalid next_action_due_at date" }, { status: 400 });
        }
        update.next_action_due_at = d;
      }
    }

    const updated = await BloodRequest.findByIdAndUpdate(id, { $set: update }, { new: true })
      .populate("bloodbank_id", "name address contact_number");

    notifyRequestChange(updated).catch((err) =>
      console.error("[tracking.notify_error]", { requestId: id, error: err.message })
    );

    console.info("[tracking.step_updated]", { requestId: id, step: updated.tracking_step });
    return NextResponse.json({ request: buildTrackingProjection(updated, { maskPii: false }) });
  } catch (error) {
    console.error("tracking PATCH error:", error);
    return NextResponse.json({ error: "Failed to update tracking" }, { status: 500 });
  }
}
