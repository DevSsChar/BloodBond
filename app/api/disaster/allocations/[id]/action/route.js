import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import DisasterAllocation from "@/models/DisasterAllocation.js";
import DisasterRequest from "@/models/DisasterRequest.js";
import { requireDisasterBetaSession } from "@/lib/disasterAuth.js";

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
  const auth = await requireDisasterBetaSession();
  if (!auth.ok) return auth.response;

  const { id } = await params;
  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const action = body?.action;
  await connectDB();

  const alloc = await DisasterAllocation.findById(id);
  if (!alloc) return NextResponse.json({ error: "Allocation not found." }, { status: 404 });

  const reqDoc = await DisasterRequest.findById(alloc.request_id);
  const item = reqDoc?.items.find((i) => i.blood_type === alloc.blood_type && i.component === alloc.component);

  if (action === "approve") {
    if (alloc.status !== "suggested") {
      return NextResponse.json({ error: "Only suggested allocations can be approved." }, { status: 409 });
    }
    const units = body?.units ? Math.max(1, Math.floor(Number(body.units))) : alloc.units;
    alloc.units = units;
    alloc.status = "approved";
    alloc.approved_at = new Date();
    alloc.approved_by = auth.session.username;
    await alloc.save();

    if (item && reqDoc) {
      item.units_allocated += alloc.units;
      recomputeRequestStatus(reqDoc);
      await reqDoc.save();
    }
    return NextResponse.json({ allocation: alloc });
  }

  if (action === "dispatch") {
    if (alloc.status !== "approved") {
      return NextResponse.json({ error: "Only approved allocations can be dispatched." }, { status: 409 });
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

  if (action === "deliver") {
    if (alloc.status !== "dispatched") {
      return NextResponse.json({ error: "Only dispatched allocations can be marked delivered." }, { status: 409 });
    }
    alloc.status = "delivered";
    alloc.delivered_at = new Date();
    await alloc.save();

    if (item && reqDoc) {
      item.units_delivered += alloc.units;
      recomputeRequestStatus(reqDoc);
      await reqDoc.save();
    }
    return NextResponse.json({ allocation: alloc });
  }

  if (action === "cancel") {
    if (alloc.status === "delivered") {
      return NextResponse.json({ error: "Delivered allocations cannot be cancelled." }, { status: 409 });
    }
    const wasApprovedOrDispatched = alloc.status === "approved" || alloc.status === "dispatched";
    alloc.status = "cancelled";
    await alloc.save();

    if (wasApprovedOrDispatched && item && reqDoc) {
      item.units_allocated = Math.max(0, item.units_allocated - alloc.units);
      recomputeRequestStatus(reqDoc);
      await reqDoc.save();
    }
    return NextResponse.json({ allocation: alloc });
  }

  return NextResponse.json({ error: "Unknown action. Use approve, dispatch, deliver, or cancel." }, { status: 400 });
}
