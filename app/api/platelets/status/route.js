import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route.js";
import connectDB from "@/db/connectDB.mjs";
import BloodBank from "@/models/BloodBank.js";
import DonorContactRequest from "@/models/DonorContactRequest.js";
import HospitalRequest from "@/models/HospitalRequest.js";
import User from "@/models/user.js";
import { getFeatureFlags } from "@/lib/featureFlags.js";
import { viewerSeesDonorDetails } from "@/lib/donorMasking.js";

// GET - Track RDP/SDP platelet requests, matched centres, and donor alert waves (hospital & blood bank).
export async function GET() {
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const user = await User.findById(session.user.id);
    if (!user || !["hospital", "bloodbank_admin"].includes(user.role)) {
      return NextResponse.json({ error: "Access denied. Hospital or blood bank role required." }, { status: 403 });
    }

    const isBank = user.role === "bloodbank_admin";
    const masking = getFeatureFlags().donorMaskingEnabled && !viewerSeesDonorDetails(user.role);

    let filter = { component: { $in: ["rdp", "sdp"] } };
    if (isBank) {
      const bank = await BloodBank.findOne({ user_id: user._id }).select("_id");
      filter.$or = [
        { bloodbank_id: user._id },
        ...(bank ? [{ matched_centre_id: bank._id }, { bloodbank_id: bank._id }] : [])
      ];
    } else {
      filter.hospital_id = user._id;
    }

    const requests = await HospitalRequest.find(filter)
      .populate("hospital_id", "name email")
      .populate("bloodbank_id", "name email")
      .populate(
        "matched_centre_id",
        "name address contact_number apheresis_slots_free apheresis_kits_available apheresis_donor_radius_km sdp_charge_inr"
      )
      .sort({ created_at: -1 });

    const reqIds = requests.map((r) => r._id);
    const alerts = await DonorContactRequest.find({
      hospitalRequestId: { $in: reqIds },
      component: "sdp"
    })
      .populate({
        path: "donorId",
        select: masking ? "blood_type" : "blood_type mobile_number user_id",
        populate: masking ? undefined : { path: "user_id", select: "name email" }
      })
      .sort({ wave: -1, createdAt: -1 });

    const alertsByReq = new Map();
    for (const a of alerts) {
      const key = String(a.hospitalRequestId);
      if (!alertsByReq.has(key)) alertsByReq.set(key, []);
      alertsByReq.get(key).push({
        _id: a._id,
        wave: a.wave || 1,
        status: a.status,
        bloodType: a.bloodType,
        standby_until: a.standby_until || null,
        requestDate: a.requestDate || a.createdAt,
        responseDate: a.responseDate || null,
        donor: masking
          ? { blood_type: a.donorId?.blood_type || a.bloodType }
          : {
              blood_type: a.donorId?.blood_type || a.bloodType,
              name: a.donorId?.user_id?.name || "Donor",
              email: a.donorId?.user_id?.email || null,
              mobile_number: a.donorId?.mobile_number || null
            }
      });
    }

    const items = requests.map((r) => {
      const list = alertsByReq.get(String(r._id)) || [];
      const counts = {
        total: list.length,
        pending: list.filter((x) => x.status === "pending").length,
        accepted: list.filter((x) => x.status === "accepted" || x.status === "completed").length,
        standby: list.filter((x) => x.status === "standby").length,
        rejected: list.filter((x) => x.status === "rejected").length
      };
      return {
        _id: r._id,
        component: r.component,
        blood_type: r.blood_type,
        units_requested: r.units_requested,
        status: r.status,
        urgency_level: r.urgency_level,
        doctor_order_confirmed: r.doctor_order_confirmed,
        needed_by: r.needed_by,
        platelet_count: r.platelet_count,
        has_bleeding: r.has_bleeding,
        rh_warning: r.rh_warning,
        charge_inr: r.charge_inr,
        transport_note: r.transport_note,
        issued_at: r.issued_at,
        created_at: r.created_at,
        assigned_donor_locked: Boolean(r.assigned_donor_id),
        hospital: r.hospital_id ? { name: r.hospital_id.name, email: r.hospital_id.email } : null,
        matched_centre: r.matched_centre_id || null,
        wave_counts: counts,
        alerts: list
      };
    });

    return NextResponse.json({
      success: true,
      role: user.role,
      masked: masking,
      requests: items
    });
  } catch (error) {
    console.error("Error fetching platelet status:", error);
    return NextResponse.json({ error: "Failed to fetch platelet tracking data" }, { status: 500 });
  }
}
