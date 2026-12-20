import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import HospitalProfile from "@/models/HospitalProfile.js";
import DisasterEvent from "@/models/DisasterEvent.js";
import DisasterRequest from "@/models/DisasterRequest.js";
import { authenticateRole } from "@/lib/roleAuth.js";
import { isFeatureEnabled } from "@/lib/featureFlags.js";
import {
  DISASTER_COMPONENTS,
  URGENCY_LEVELS,
  computeTriageScore,
  normalizeBloodType
} from "@/lib/disaster.js";

export const dynamic = "force-dynamic";

export async function POST(req) {
  if (!isFeatureEnabled("disasterCommandEnabled")) {
    return NextResponse.json({ error: "Disaster Command is disabled." }, { status: 403 });
  }

  const auth = await authenticateRole(req, ["hospital"]);
  if (!auth.success) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  await connectDB();
  const hospital = await HospitalProfile.findOne({ user_id: auth.userId }).lean();
  if (!hospital) {
    return NextResponse.json({ error: "Hospital profile not found." }, { status: 404 });
  }

  const eventId = body?.event_id;
  const urgency = URGENCY_LEVELS.includes(body?.urgency) ? body.urgency : "within_1h";
  const patientCount = Math.max(1, Number(body?.patient_count) || 1);
  const clientRequestId = typeof body?.client_request_id === "string" ? body.client_request_id.trim() : undefined;
  const rawItems = Array.isArray(body?.items) ? body.items : [];

  const items = rawItems
    .map((item) => ({
      blood_type: normalizeBloodType(item?.blood_type),
      component: DISASTER_COMPONENTS.includes(item?.component) ? item.component : "whole_blood",
      units_requested: Math.max(0, Math.floor(Number(item?.units_requested) || 0)),
      units_allocated: 0,
      units_delivered: 0
    }))
    .filter((i) => i.blood_type && i.units_requested > 0);

  if (!eventId || items.length === 0) {
    return NextResponse.json({ error: "event_id and at least one blood item are required." }, { status: 400 });
  }

  if (clientRequestId) {
    const existing = await DisasterRequest.findOne({ client_request_id: clientRequestId }).lean();
    if (existing) return NextResponse.json({ request: existing, deduplicated: true });
  }

  const event = await DisasterEvent.findById(eventId).lean();
  if (!event || event.status !== "active") {
    return NextResponse.json({ error: "Active disaster event not found." }, { status: 404 });
  }

  const request = await DisasterRequest.create({
    event_id: event._id,
    hospital_id: hospital._id,
    hospital_name: hospital.name,
    location: { lat: hospital.latitude, lng: hospital.longitude },
    urgency,
    patient_count: patientCount,
    items,
    priority_score: computeTriageScore({ urgency, patientCount, items }),
    client_request_id: clientRequestId || undefined,
    created_by: auth.user.email
  });

  return NextResponse.json({ request }, { status: 201 });
}
