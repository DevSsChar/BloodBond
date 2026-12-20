import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import DisasterEvent from "@/models/DisasterEvent.js";
import DisasterRequest from "@/models/DisasterRequest.js";
import { requireDisasterBetaSession } from "@/lib/disasterAuth.js";
import {
  DISASTER_COMPONENTS,
  URGENCY_LEVELS,
  computeTriageScore,
  normalizeBloodType
} from "@/lib/disaster.js";

export const dynamic = "force-dynamic";

export async function POST(req) {
  const auth = await requireDisasterBetaSession();
  if (!auth.ok) return auth.response;

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const eventId = body?.event_id;
  const hospitalName = typeof body?.hospital_name === "string" ? body.hospital_name.trim() : "";
  const lat = Number(body?.lat);
  const lng = Number(body?.lng);
  const urgency = URGENCY_LEVELS.includes(body?.urgency) ? body.urgency : "within_1h";
  const patientCount = Math.max(1, Number(body?.patient_count) || 1);
  const clientRequestId = typeof body?.client_request_id === "string" ? body.client_request_id.trim() : undefined;
  const rawItems = Array.isArray(body?.items) ? body.items : [];

  if (!eventId || !hospitalName || !Number.isFinite(lat) || !Number.isFinite(lng) || rawItems.length === 0) {
    return NextResponse.json(
      { error: "event_id, hospital_name, lat, lng, and non-empty items are required." },
      { status: 400 }
    );
  }

  const items = rawItems
    .map((item) => ({
      blood_type: normalizeBloodType(item?.blood_type),
      component: DISASTER_COMPONENTS.includes(item?.component) ? item.component : "rbc",
      units_requested: Math.max(0, Math.floor(Number(item?.units_requested) || 0)),
      units_allocated: 0,
      units_delivered: 0
    }))
    .filter((i) => i.blood_type && i.units_requested > 0);

  if (items.length === 0) {
    return NextResponse.json({ error: "At least one valid blood item is required." }, { status: 400 });
  }

  await connectDB();

  // Idempotent return for offline PWA retries
  if (clientRequestId) {
    const existing = await DisasterRequest.findOne({ client_request_id: clientRequestId }).lean();
    if (existing) return NextResponse.json({ request: existing, deduplicated: true });
  }

  const event = await DisasterEvent.findById(eventId).lean();
  if (!event || event.status !== "active") {
    return NextResponse.json({ error: "Active disaster event not found." }, { status: 404 });
  }

  const priorityScore = computeTriageScore({ urgency, patientCount, items });
  const request = await DisasterRequest.create({
    event_id: event._id,
    hospital_name: hospitalName,
    location: { lat, lng },
    urgency,
    patient_count: patientCount,
    items,
    priority_score: priorityScore,
    client_request_id: clientRequestId || undefined,
    created_by: auth.session.username
  });

  return NextResponse.json({ request }, { status: 201 });
}
