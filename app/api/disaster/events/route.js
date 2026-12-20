import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import DisasterEvent from "@/models/DisasterEvent.js";
import { requireDisasterBetaSession } from "@/lib/disasterAuth.js";
import { DEFAULT_RADIUS_KM } from "@/lib/disaster.js";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireDisasterBetaSession();
  if (!auth.ok) return auth.response;

  await connectDB();
  const events = await DisasterEvent.find().sort({ status: 1, triggered_at: -1 }).limit(20).lean();
  return NextResponse.json({ events });
}

export async function POST(req) {
  const auth = await requireDisasterBetaSession();
  if (!auth.ok) return auth.response;

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const title = typeof body?.title === "string" ? body.title.trim() : "";
  const lat = Number(body?.lat);
  const lng = Number(body?.lng);
  const radiusKm = Number(body?.radius_km ?? DEFAULT_RADIUS_KM);
  const estimatedInjured = Math.max(0, Number(body?.estimated_injured) || 0);
  const type = ["accident", "flood", "outbreak", "other"].includes(body?.type) ? body.type : "accident";

  if (!title || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return NextResponse.json({ error: "title, lat, and lng are required." }, { status: 400 });
  }

  await connectDB();
  const event = await DisasterEvent.create({
    title,
    type,
    status: "active",
    center: { lat, lng },
    radius_km: Number.isFinite(radiusKm) && radiusKm > 0 ? Math.min(radiusKm, 300) : DEFAULT_RADIUS_KM,
    estimated_injured: estimatedInjured,
    triggered_by: `${auth.session.username} (${auth.session.email})`
  });

  return NextResponse.json({ event }, { status: 201 });
}
