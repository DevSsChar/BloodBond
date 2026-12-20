import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route.js";
import connectDB from "@/db/connectDB.mjs";
import BloodBank from "@/models/BloodBank.js";
import User from "@/models/user.js";
import { isFeatureEnabled } from "@/lib/featureFlags.js";
import { DEFAULT_DONOR_RADIUS_KM, MAX_SDP_CHARGE_INR, haversineKm } from "@/lib/platelets.js";

// POST - Find nearest apheresis-capable blood banks with a free slot and kits in stock.
export async function POST(req) {
  try {
    if (!isFeatureEnabled("plateletSurgeEnabled")) {
      return NextResponse.json({ error: "Platelet Surge Mode is not enabled" }, { status: 403 });
    }

    await connectDB();
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const user = await User.findById(session.user.id);
    if (!user || !["hospital", "bloodbank_admin"].includes(user.role)) {
      return NextResponse.json({ error: "Access denied. Hospital or blood bank role required." }, { status: 403 });
    }

    const { latitude, longitude, maxDistanceKm = 50 } = await req.json();
    const lat = Number(latitude);
    const lng = Number(longitude);
    const hasCoords = Number.isFinite(lat) && Number.isFinite(lng);

    const banks = await BloodBank.find({
      has_apheresis_machine: true,
      apheresis_slots_free: { $gt: 0 },
      apheresis_kits_available: { $gt: 0 }
    }).select(
      "name address latitude longitude contact_number has_apheresis_machine apheresis_slots_free apheresis_kits_available apheresis_donor_radius_km sdp_charge_inr"
    );

    const centres = banks
      .map((b) => {
        const distanceKm = hasCoords ? haversineKm(lat, lng, b.latitude, b.longitude) : null;
        return {
          _id: b._id,
          name: b.name,
          address: b.address,
          contact_number: b.contact_number,
          latitude: b.latitude,
          longitude: b.longitude,
          distance_km: distanceKm !== null ? Number(distanceKm.toFixed(2)) : null,
          apheresis_slots_free: b.apheresis_slots_free,
          apheresis_kits_available: b.apheresis_kits_available,
          apheresis_donor_radius_km: b.apheresis_donor_radius_km || DEFAULT_DONOR_RADIUS_KM,
          sdp_charge_inr: b.sdp_charge_inr,
          sdp_charge_cap_inr: MAX_SDP_CHARGE_INR
        };
      })
      .filter((c) => c.distance_km === null || c.distance_km <= Number(maxDistanceKm))
      .sort((a, b) => (a.distance_km ?? Infinity) - (b.distance_km ?? Infinity));

    return NextResponse.json({
      success: true,
      count: centres.length,
      centres
    });
  } catch (error) {
    console.error("Error matching apheresis centre:", error);
    return NextResponse.json({ error: "Failed to match apheresis centre" }, { status: 500 });
  }
}
