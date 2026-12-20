import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import BloodBank from "@/models/BloodBank.js";
import HospitalProfile from "@/models/HospitalProfile.js";
import DisasterEvent from "@/models/DisasterEvent.js";
import DisasterRequest from "@/models/DisasterRequest.js";
import DisasterAllocation from "@/models/DisasterAllocation.js";
import DisasterDonorWave from "@/models/DisasterDonorWave.js";
import InAppNotification from "@/models/InAppNotification.js";
import { authenticateRole } from "@/lib/roleAuth.js";
import { isFeatureEnabled } from "@/lib/featureFlags.js";
import { haversineKm } from "@/lib/disaster.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  if (!isFeatureEnabled("disasterCommandEnabled")) {
    return NextResponse.json({ enabled: false, active: false, events: [] });
  }

  const auth = await authenticateRole(req, ["hospital", "bloodbank_admin"]);
  if (!auth.success) {
    return NextResponse.json({ enabled: true, active: false, events: [] });
  }

  await connectDB();

  const profile = auth.role === "bloodbank_admin"
    ? await BloodBank.findOne({ user_id: auth.userId }).lean()
    : await HospitalProfile.findOne({ user_id: auth.userId }).lean();

  if (!profile) {
    return NextResponse.json({ enabled: true, active: false, role: auth.role, profile: null, events: [] });
  }

  const activeEvents = await DisasterEvent.find({ status: "active" }).sort({ triggered_at: -1 }).lean();
  const nearby = activeEvents
    .map((ev) => ({
      ...ev,
      distance_km: Math.round(haversineKm(profile.latitude, profile.longitude, ev.center.lat, ev.center.lng) * 10) / 10
    }))
    .filter((ev) => ev.distance_km <= (ev.radius_km || 50));

  const eventIds = nearby.map((e) => e._id);
  let requests = [];
  let allocations = [];
  let donorWaves = [];
  let notifications = [];

  if (eventIds.length > 0) {
    if (auth.role === "hospital") {
      requests = await DisasterRequest.find({
        event_id: { $in: eventIds },
        $or: [{ hospital_id: profile._id }, { hospital_name: profile.name }]
      }).sort({ createdAt: -1 }).lean();
      const reqIds = requests.map((r) => r._id);
      allocations = reqIds.length
        ? await DisasterAllocation.find({ request_id: { $in: reqIds } }).sort({ createdAt: -1 }).lean()
        : [];
      donorWaves = await DisasterDonorWave.find({
        event_id: { $in: eventIds },
        status: "sent"
      }).sort({ createdAt: -1 }).lean();
    } else {
      allocations = await DisasterAllocation.find({
        event_id: { $in: eventIds },
        from_bank_id: profile._id
      }).sort({ createdAt: -1 }).lean();
      donorWaves = await DisasterDonorWave.find({
        event_id: { $in: eventIds },
        blood_bank_id: profile._id
      }).sort({ createdAt: -1 }).lean();
      notifications = await InAppNotification.find({
        user_id: auth.userId,
        "metadata.wave_id": { $exists: true }
      }).sort({ createdAt: -1 }).limit(10).lean();
    }
  }

  return NextResponse.json({
    enabled: true,
    active: nearby.length > 0,
    role: auth.role,
    profile: {
      _id: profile._id,
      name: profile.name,
      address: profile.address,
      latitude: profile.latitude,
      longitude: profile.longitude
    },
    events: nearby,
    requests,
    allocations,
    donorWaves,
    notifications
  });
}
