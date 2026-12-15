import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import BloodRequest from "@/models/BloodRequest.js";
import User from "@/models/user.js";
import { getToken } from "next-auth/jwt";
import EmergencySlip from "@/models/EmergencySlip.js";
import PhoneVerification from "@/models/PhoneVerification.js";
import { getFeatureFlags } from "@/lib/featureFlags.js";
import { loadVerification } from "@/lib/emergencyVerification.js";
import { sameSlipData, sanitizeSlipData } from "@/lib/slipSchema.js";
import { normalizeIndianMobile } from "@/lib/validators.js";
import { rateLimited } from "@/lib/abuseGuard.js";

export async function POST(req) {
  try {
    await connectDB();
    
    // Get user token (optional for emergency requests)
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    
    const body = await req.json();
    const {
      patientName,
      contactNumber,
      bloodType,
      unitsRequired,
      hospitalLocation,
      emergencyDetails,
      latitude,
      longitude,
      selectedBloodBankId,
      isLoggedIn,
      requesterName,
      requesterPhone,
      relationToPatient,
      verificationId,
      verificationSecret,
      slipId,
      slipData
    } = body;

    const derivedHospitalLocation = hospitalLocation || (
      latitude !== null && longitude !== null
        ? `Current location (${latitude}, ${longitude})`
        : null
    );

    // Validate required fields
    if (!patientName || !contactNumber || !bloodType || !unitsRequired || !emergencyDetails || !selectedBloodBankId) {
      return NextResponse.json(
        { error: "All fields are required" },
        { status: 400 }
      );
    }

    const contactMobile = normalizeIndianMobile(contactNumber);
    if (!contactMobile) {
      return NextResponse.json(
        { error: "Enter a valid 10-digit Indian mobile number (starting 6-9) for the patient contact" },
        { status: 400 }
      );
    }
    const requesterPhoneNormalized = isLoggedIn && token ? null : normalizeIndianMobile(requesterPhone);
    if (!(isLoggedIn && token) && !requesterPhoneNormalized) {
      return NextResponse.json({ error: "Enter your own valid 10-digit Indian mobile number (starting 6-9)" }, { status: 400 });
    }

    // Anonymous submissions: 3 per hour per IP.
    if (!(isLoggedIn && token) && await rateLimited(req, "emergency-submit", 3, 60 * 60 * 1000)) {
      return NextResponse.json({ error: "Too many requests. Please try again later." }, { status: 429 });
    }

    // Additional validation for non-logged-in users
    if (!(isLoggedIn && token) && (!requesterName || !requesterPhone || !relationToPatient)) {
      return NextResponse.json(
        { error: "Requester information is required for emergency access" },
        { status: 400 }
      );
    }

    let user = null;
    
    // Handle logged-in users
    if (token && isLoggedIn) {
      user = await User.findOne({ email: token.email });
      if (!user) {
        return NextResponse.json(
          { error: "User not found" },
          { status: 404 }
        );
      }
    }

    // Anonymous requests must prove phone ownership and attach a doctor's slip.
    // Gate on the server-derived user, never on the client-supplied isLoggedIn flag.
    const gated = getFeatureFlags().emergencyVerificationEnabled && !user;
    let verification = null;
    let slip = null;
    let confirmedSlip = null;

    if (gated) {
      verification = await loadVerification(verificationId, verificationSecret);
      if (!verification || verification.status !== "verified") {
        return NextResponse.json({ error: "Verify your phone number before submitting" }, { status: 403 });
      }
      // The number typed on the form must be the one Telegram verified.
      if (verification.expected_mobile !== requesterPhoneNormalized) {
        return NextResponse.json({ error: "The mobile number does not match the verified number" }, { status: 400 });
      }
      slip = await EmergencySlip.findOne({ _id: slipId, verification_id: verification._id, request_id: null });
      if (!slip) {
        return NextResponse.json({ error: "Upload the doctor's slip before submitting" }, { status: 400 });
      }
      const checked = sanitizeSlipData(slipData, { strict: true });
      if (!checked.ok) {
        return NextResponse.json({ error: `Slip details incomplete: ${checked.errors.join(", ")}` }, { status: 400 });
      }
      confirmedSlip = checked.data;

      // Single-use: claim the verification atomically so it cannot back two requests.
      const claimed = await PhoneVerification.findOneAndUpdate(
        { _id: verification._id, status: "verified" },
        { status: "consumed" }
      );
      if (!claimed) {
        return NextResponse.json({ error: "This verification was already used" }, { status: 409 });
      }
    }

    // Create emergency blood request
    const emergencyRequestData = {
      bloodbank_id: selectedBloodBankId,
      blood_type: bloodType,
      units_required: parseInt(unitsRequired),
      request_type: "emergency",
      status: "pending",
      emergency_contact_name: patientName,
      emergency_contact_mobile: contactMobile,
      emergency_details: emergencyDetails,
      hospital_location: derivedHospitalLocation,
      user_latitude: latitude,
      user_longitude: longitude
    };

    // Add user reference for logged-in users, or store requester info for non-logged-in users
    if (user) {
      emergencyRequestData.requested_by_user = user._id;
    } else {
      // Store requester information for non-logged-in emergency requests
      emergencyRequestData.emergency_requester_name = requesterName;
      emergencyRequestData.emergency_requester_phone = requesterPhoneNormalized;
      emergencyRequestData.relation_to_patient = relationToPatient;
      emergencyRequestData.requested_by_user = null; // No user reference
    }

    if (gated) {
      emergencyRequestData.requester_verified_mobile = verification.verified_mobile;
      emergencyRequestData.verification_id = verification._id;
      emergencyRequestData.slip_id = slip._id;
      emergencyRequestData.slip_data = confirmedSlip;
      emergencyRequestData.slip_data_user_edited = !sameSlipData(confirmedSlip, slip.ocr_raw);
    }

    let emergencyRequest;
    try {
      emergencyRequest = await BloodRequest.create(emergencyRequestData);
    } catch (createError) {
      if (gated) await PhoneVerification.updateOne({ _id: verification._id }, { status: "verified" });
      throw createError;
    }

    if (gated) {
      // Slip now belongs to the request: stop the unattached-upload TTL.
      await EmergencySlip.updateOne(
        { _id: slip._id },
        { $set: { request_id: emergencyRequest._id }, $unset: { expires_at: 1 } }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Emergency blood request submitted successfully",
      requestId: emergencyRequest._id
    });

  } catch (error) {
    console.error("Emergency request error:", error);
    return NextResponse.json(
      { error: "Failed to submit emergency request" },
      { status: 500 }
    );
  }
}
