import { NextResponse } from "next/server";
import { requireDisasterBetaSession } from "@/lib/disasterAuth.js";
import { getEventSnapshot } from "@/lib/disasterService.js";

export const dynamic = "force-dynamic";

export async function GET(_req, { params }) {
  const auth = await requireDisasterBetaSession();
  if (!auth.ok) return auth.response;

  const { id } = await params;
  const snapshot = await getEventSnapshot(id);
  if (!snapshot) return NextResponse.json({ error: "Disaster event not found." }, { status: 404 });

  return NextResponse.json(snapshot);
}
