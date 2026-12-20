import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route.js";
import connectDB from "@/db/connectDB.mjs";
import BloodBank from "@/models/BloodBank.js";
import Donation from "@/models/Donation.js";
import Donor from "@/models/Doner.js";
import DonorContactRequest from "@/models/DonorContactRequest.js";
import HospitalRequest from "@/models/HospitalRequest.js";
import InAppNotification from "@/models/InAppNotification.js";
import User from "@/models/user.js";
import { isFeatureEnabled } from "@/lib/featureFlags.js";
import { isMailerConfigured, sendMail } from "@/lib/mailer.js";
import {
  DEFAULT_DONOR_RADIUS_KM,
  DEFAULT_WAVE_SIZE,
  STANDBY_HOURS,
  haversineKm,
  isApheresisEligible
} from "@/lib/platelets.js";

// POST - Alert a wave of eligible apheresis-ready donors for a hospital-confirmed SDP request.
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

    const actor = await User.findById(session.user.id);
    if (!actor || actor.role !== "bloodbank_admin") {
      return NextResponse.json({ error: "Access denied. Only blood banks can alert donor waves." }, { status: 403 });
    }

    const { hospitalRequestId, centreId = null, waveSize = DEFAULT_WAVE_SIZE, radiusKm: overrideRadiusKm = null } = await req.json();
    if (!hospitalRequestId) {
      return NextResponse.json({ error: "hospitalRequestId is required" }, { status: 400 });
    }

    const hospitalRequest = await HospitalRequest.findById(hospitalRequestId);
    if (!hospitalRequest) {
      return NextResponse.json({ error: "Hospital request not found" }, { status: 404 });
    }
    if (hospitalRequest.component !== "sdp" || !hospitalRequest.doctor_order_confirmed) {
      return NextResponse.json(
        { error: "Only doctor-ordered, hospital-confirmed SDP requests can alert apheresis donors" },
        { status: 400 }
      );
    }

    const targetCentreId = centreId || hospitalRequest.matched_centre_id || hospitalRequest.bloodbank_id;
    const centre = await BloodBank.findOne({
      $or: [{ _id: targetCentreId }, { user_id: targetCentreId }]
    });
    if (!centre) {
      return NextResponse.json({ error: "Apheresis centre not found" }, { status: 404 });
    }
    if (!centre.has_apheresis_machine || centre.apheresis_slots_free < 1 || centre.apheresis_kits_available < 1) {
      return NextResponse.json(
        { error: "Selected centre lacks an apheresis machine, free slot, or kit in stock" },
        { status: 400 }
      );
    }

    const parsedOverride = overrideRadiusKm !== null && overrideRadiusKm !== "" ? Number(overrideRadiusKm) : null;
    const radiusKm =
      parsedOverride !== null && Number.isFinite(parsedOverride) && parsedOverride >= 1 && parsedOverride <= 100
        ? parsedOverride
        : Number(centre.apheresis_donor_radius_km) || DEFAULT_DONOR_RADIUS_KM;
    const existingAlerts = await DonorContactRequest.find({
      hospitalRequestId: hospitalRequest._id,
      component: "sdp"
    }).select("donorId wave");
    const alreadyAlerted = new Set(existingAlerts.map((a) => String(a.donorId)));
    const nextWave = existingAlerts.reduce((max, a) => Math.max(max, a.wave || 1), 0) + 1;

    // Fetch apheresis-ready same-group donors; filter by centre radius + NBTC 2017 in JS to handle zero/missing coords safely.
    const candidates = await Donor.find({
      blood_type: hospitalRequest.blood_type,
      apheresis_ready: true,
      permanently_deferred: { $ne: true }
    }).populate("user_id", "name email");

    const now = new Date();
    const yearAgo = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
    const eligible = [];
    const skipped_summary = [];

    for (const donor of candidates) {
      if (alreadyAlerted.has(String(donor._id))) continue;

      const coords = donor.current_location?.coordinates;
      let distKm = null;
      if (Array.isArray(coords) && coords.length === 2 && (coords[0] !== 0 || coords[1] !== 0)) {
        distKm = haversineKm(centre.latitude, centre.longitude, coords[1], coords[0]);
        if (distKm !== null && distKm > radiusKm) {
          skipped_summary.push({
            donor_id: donor._id,
            blood_type: donor.blood_type,
            distance_km: Number(distKm.toFixed(1)),
            reasons: [`Outside ${radiusKm} km radius (${distKm.toFixed(1)} km away)`]
          });
          continue;
        }
      }

      const donorUserId = donor.user_id?._id || donor.user_id;
      const recentSdp = await Donation.find({
        donor_id: donorUserId,
        component: "sdp",
        donated_at: { $gte: yearAgo }
      })
        .sort({ donated_at: -1 })
        .select("donated_at");
      const lastWb = await Donation.findOne({
        donor_id: donorUserId,
        component: { $ne: "sdp" }
      })
        .sort({ donated_at: -1 })
        .select("donated_at");

      const check = isApheresisEligible(
        donor,
        {
          lastApheresisAt: recentSdp[0]?.donated_at || donor.last_apheresis_at || null,
          apheresisDatesLastYear: recentSdp.map((d) => d.donated_at),
          lastWholeBloodAt: lastWb?.donated_at || donor.last_donation_date || null
        },
        now
      );

      if (check.eligible) {
        eligible.push({ donor, distKm });
      } else {
        skipped_summary.push({
          donor_id: donor._id,
          blood_type: donor.blood_type,
          distance_km: distKm !== null ? Number(distKm.toFixed(1)) : null,
          reasons: check.reasons
        });
      }
    }

    eligible.sort((a, b) => (a.distKm ?? 9999) - (b.distKm ?? 9999));
    const selected = eligible.slice(0, Math.max(1, Math.min(20, Number(waveSize) || DEFAULT_WAVE_SIZE)));

    if (!selected.length) {
      const countsByReason = {};
      for (const s of skipped_summary) {
        const key = s.reasons?.[0]?.startsWith("Outside ")
          ? `outside ${radiusKm} km radius`
          : (s.reasons?.[0] || "ineligible");
        countsByReason[key] = (countsByReason[key] || 0) + 1;
      }
      const breakdown = Object.entries(countsByReason)
        .map(([reason, count]) => `${count} ${reason}`)
        .join("; ");
      return NextResponse.json({
        success: true,
        wave: nextWave,
        radius_km: radiusKm,
        alerted_count: 0,
        candidates_checked: candidates.length,
        skipped_summary,
        message: `Alerted 0 donors (${candidates.length} apheresis-ready ${hospitalRequest.blood_type} checked): ${breakdown || "no eligible donors found"}.`
      });
    }

    const expiresAt = new Date(now.getTime() + STANDBY_HOURS * 60 * 60 * 1000);
    const createdRequests = [];
    const canMail = isMailerConfigured();

    for (const { donor } of selected) {
      const donorUser = donor.user_id;
      const reqDoc = await DonorContactRequest.create({
        requesterId: actor._id,
        donorId: donor._id,
        bloodType: hospitalRequest.blood_type,
        component: "sdp",
        hospitalRequestId: hospitalRequest._id,
        wave: nextWave,
        urgencyLevel: "Critical",
        message: `Urgent SDP (Single Donor Platelets) request for ${hospitalRequest.blood_type} at ${centre.name}. Approx. 60–90 min apheresis donation. Please avoid aspirin/NSAIDs; platelet count is checked on arrival.`,
        status: "pending",
        expiresAt
      });
      createdRequests.push(reqDoc._id);

      if (donorUser?._id) {
        await InAppNotification.create({
          user_id: donorUser._id,
          type: "sdp_wave_alert",
          title: `Urgent ${hospitalRequest.blood_type} Platelet (SDP) Request`,
          message: `${centre.name} needs an apheresis donor (~60–90 min). Open Donor Requests to accept or decline.`,
          send_date: now,
          metadata: {
            contactRequestId: reqDoc._id,
            hospitalRequestId: hospitalRequest._id,
            centreId: centre._id,
            wave: nextWave
          }
        }).catch((err) => console.error("SDP in-app notify error:", err.message));
      }

      if (canMail && donorUser?.email) {
        sendMail({
          to: donorUser.email,
          subject: `Urgent ${hospitalRequest.blood_type} Platelet (SDP) Request — ${centre.name}`,
          text: [
            `Hi ${donorUser.name || "Donor"},`,
            "",
            `${centre.name} has a hospital-confirmed urgent request for ${hospitalRequest.blood_type} Single Donor Platelets (SDP).`,
            "Estimated time: 60–90 minutes. Your platelet count will be checked before collection.",
            "Please do not donate if you recently took aspirin or similar medicines.",
            "",
            "Please respond in BloodBond under Donor Requests."
          ].join("\n")
        }).catch((err) => console.error("SDP email notify error:", err.message));
      }
    }

    hospitalRequest.matched_centre_id = centre._id;
    await hospitalRequest.save();

    return NextResponse.json({
      success: true,
      wave: nextWave,
      centre_id: centre._id,
      centre_name: centre.name,
      radius_km: radiusKm,
      alerted_count: createdRequests.length,
      skipped_summary,
      request_ids: createdRequests
    });
  } catch (error) {
    console.error("Error alerting SDP donor wave:", error);
    return NextResponse.json({ error: "Failed to alert donor wave" }, { status: 500 });
  }
}
