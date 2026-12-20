import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import DisasterAllocation from "@/models/DisasterAllocation.js";
import DisasterDonorWave from "@/models/DisasterDonorWave.js";
import { requireDisasterBetaSession } from "@/lib/disasterAuth.js";
import { getEventSnapshot } from "@/lib/disasterService.js";
import { suggestAllocations } from "@/lib/disaster.js";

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
  if (!eventId) return NextResponse.json({ error: "event_id is required." }, { status: 400 });

  await connectDB();
  const snapshot = await getEventSnapshot(eventId);
  if (!snapshot || snapshot.event.status !== "active") {
    return NextResponse.json({ error: "Active disaster event not found." }, { status: 404 });
  }

  const openRequests = snapshot.requests.filter((r) => ["open", "partially_allocated"].includes(r.status));
  const { allocations, unmetGaps } = suggestAllocations({
    requests: openRequests,
    banks: snapshot.banks
  });

  // Replace stale unapproved suggestions so re-running stays clean.
  await DisasterAllocation.deleteMany({ event_id: snapshot.event._id, status: "suggested" });

  const created = allocations.length
    ? await DisasterAllocation.insertMany(
        allocations.map((a) => ({
          event_id: snapshot.event._id,
          request_id: a.request_id,
          from_bank_id: a.from_bank_id,
          from_bank_name: a.from_bank_name,
          to_hospital_name: a.to_hospital_name,
          blood_type: a.blood_type,
          component: a.component,
          units: a.units,
          distance_km: a.distance_km,
          status: "suggested"
        }))
      )
    : [];

  // Subtract units already donated via donor waves (pending screening) from unmet gaps
  const remainingWaveCredits = { ...(snapshot.waveDonationsByGroup || {}) };
  const adjustedGaps = unmetGaps.map((g) => {
    const credit = remainingWaveCredits[g.blood_type] || 0;
    const used = Math.min(credit, g.units_short);
    remainingWaveCredits[g.blood_type] = credit - used;
    return { ...g, covered_by_wave: used, units_remaining: g.units_short - used };
  });

  // Auto-suggest targeted donor call waves for critical shortages (e.g. O-) AND still-unmet gaps
  const waveGroups = new Set([
    ...snapshot.shortages.map((s) => s.blood_type),
    ...adjustedGaps.filter((g) => g.units_remaining > 0).map((g) => g.blood_type)
  ]);

  for (const bloodType of waveGroups) {
    const lowest = snapshot.banks
      .map((b) => {
        const total = (b.stock || [])
          .filter((row) => row.blood_type === bloodType)
          .reduce((sum, row) => sum + (Number(row.units_available) || 0), 0);
        return { bank_id: b._id, bank_name: b.name, total };
      })
      .sort((a, b) => a.total - b.total)[0];
    if (!lowest) continue;

    const exists = await DisasterDonorWave.exists({
      event_id: snapshot.event._id,
      blood_bank_id: lowest.bank_id,
      blood_type: bloodType,
      status: { $in: ["suggested", "approved", "sent"] }
    });
    if (!exists) {
      await DisasterDonorWave.create({
        event_id: snapshot.event._id,
        blood_bank_id: lowest.bank_id,
        blood_bank_name: lowest.bank_name,
        blood_type: bloodType,
        status: "suggested"
      });
    }
  }

  return NextResponse.json({
    allocations: created,
    unmetGaps: adjustedGaps,
    shortages: snapshot.shortages,
    waveDonationsByGroup: snapshot.waveDonationsByGroup
  });
}
