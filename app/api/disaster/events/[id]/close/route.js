import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import DisasterEvent from "@/models/DisasterEvent.js";
import DisasterRequest from "@/models/DisasterRequest.js";
import DisasterAllocation from "@/models/DisasterAllocation.js";
import DisasterDonorWave from "@/models/DisasterDonorWave.js";
import { requireDisasterBetaSession } from "@/lib/disasterAuth.js";
import { buildCloseOutSummary } from "@/lib/disaster.js";

export const dynamic = "force-dynamic";

export async function POST(_req, { params }) {
  const auth = await requireDisasterBetaSession();
  if (!auth.ok) return auth.response;

  const { id } = await params;
  await connectDB();

  const event = await DisasterEvent.findById(id);
  if (!event) return NextResponse.json({ error: "Disaster event not found." }, { status: 404 });
  if (event.status === "closed") {
    return NextResponse.json({ event, report: event.close_out_report });
  }

  const [requests, allocations, donorWaves] = await Promise.all([
    DisasterRequest.find({ event_id: event._id }).lean(),
    DisasterAllocation.find({ event_id: event._id }).lean(),
    DisasterDonorWave.find({ event_id: event._id }).lean()
  ]);

  const report = buildCloseOutSummary({ event: event.toObject(), requests, allocations, donorWaves });
  event.status = "closed";
  event.closed_by = `${auth.session.username} (${auth.session.email})`;
  event.closed_at = new Date();
  event.close_out_report = report;
  await event.save();

  return NextResponse.json({ event, report });
}
