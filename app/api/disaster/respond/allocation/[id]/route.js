import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import BloodBank from "@/models/BloodBank.js";
import HospitalProfile from "@/models/HospitalProfile.js";
import DisasterAllocation from "@/models/DisasterAllocation.js";
import DisasterRequest from "@/models/DisasterRequest.js";
import { authenticateRole } from "@/lib/roleAuth.js";
import { isFeatureEnabled } from "@/lib/featureFlags.js";

export const dynamic = "force-dynamic";

function recomputeRequestStatus(reqDoc) {
  const allFulfilled = reqDoc.items.every((i) => i.units_delivered >= i.units_requested);
  const allAllocated = reqDoc.items.every((i) => i.units_allocated >= i.units_requested);
  const anyAllocated = reqDoc.items.some((i) => i.units_allocated > 0 || i.units_delivered > 0);
  if (allFulfilled) reqDoc.status = "fulfilled";
  else if (allAllocated) reqDoc.status = "allocated";
  else if (anyAllocated) reqDoc.status = "partially_allocated";
  else reqDoc.status = "open";
}

export async function POST(req, { params }) {
  if (!isFeatureEnabled("disasterCommandEnabled")) {
    return NextResponse.json({ error: "Disaster Command is disabled." }, { status: 403 });
  }

  const auth = await authenticateRole(req, ["hospital", "bloodbank_admin"]);
  if (!auth.success) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;
  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  await connectDB();
  const alloc = await DisasterAllocation.findById(id);
  if (!alloc) return NextResponse.json({ error: "Allocation not found." }, { status: 404 });

  if (auth.role === "bloodbank_admin") {
    const bank = await BloodBank.findOne({ user_id: auth.userId }).lean();
    if (!bank || String(alloc.from_bank_id) !== String(bank._id)) {
      return NextResponse.json({ error: "Not authorized for this blood bank's allocation." }, { status: 403 });
    }
    if (body?.action !== "dispatch" || alloc.status !== "approved") {
      return NextResponse.json({ error: "Blood banks can only dispatch approved allocations." }, { status: 409 });
    }
    const bags = Array.isArray(body?.bag_numbers)
      ? body.bag_numbers.map((b) => String(b).trim()).filter(Boolean)
      : String(body?.bag_numbers || "").split(",").map((b) => b.trim()).filter(Boolean);
    if (bags.length === 0) {
      return NextResponse.json({ error: "At least one bag number is required on dispatch." }, { status: 400 });
    }
    alloc.bag_numbers = bags;
    alloc.status = "dispatched";
    alloc.dispatched_at = new Date();
    await alloc.save();
    return NextResponse.json({ allocation: alloc });
  }

  // Hospital confirming delivery
  const hospital = await HospitalProfile.findOne({ user_id: auth.userId }).lean();
  const reqDoc = await DisasterRequest.findById(alloc.request_id);
  const ownsReq = hospital && reqDoc && (
    (reqDoc.hospital_id && String(reqDoc.hospital_id) === String(hospital._id)) ||
    reqDoc.hospital_name === hospital.name
  );
  if (!ownsReq) {
    return NextResponse.json({ error: "Not authorized for this hospital's allocation." }, { status: 403 });
  }
  if (body?.action !== "deliver" || alloc.status !== "dispatched") {
    return NextResponse.json({ error: "Hospitals can only confirm dispatched allocations." }, { status: 409 });
  }

  alloc.status = "delivered";
  alloc.delivered_at = new Date();
  await alloc.save();

  const item = reqDoc.items.find((i) => i.blood_type === alloc.blood_type && i.component === alloc.component);
  if (item) {
    item.units_delivered += alloc.units;
    recomputeRequestStatus(reqDoc);
    await reqDoc.save();
  }

  return NextResponse.json({ allocation: alloc });
}
