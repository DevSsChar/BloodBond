import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import Donation from "@/models/Donation.js";
import { authenticateRole } from "@/lib/roleAuth.js";
import { recordCompletedDonation } from "@/lib/donations.js";

export async function POST(req) {
  // Protect route - only blood bank admins can record completed donations
  const auth = await authenticateRole(req, ['bloodbank_admin']);
  if (!auth.success) {
    return NextResponse.json(
      { error: auth.error },
      { status: auth.status }
    );
  }

  await connectDB();

  try {
    const body = await req.json();
    const {
      donor_id,
      bloodbank_id,
      blood_type,
      units_donated = 1,
      donated_at = null,
      add_to_inventory = false,
      expiry_date = null,
      component = "whole_blood",
      platelet_count_pre_check = null,
      hemoglobin_pre_check = null,
      medication_check_passed = null
    } = body;

    if (!donor_id) {
      return NextResponse.json(
        { error: "donor_id is required" },
        { status: 400 }
      );
    }

    if (Number(units_donated) <= 0) {
      return NextResponse.json(
        { error: "Units donated must be a positive number" },
        { status: 400 }
      );
    }

    const result = await recordCompletedDonation({
      donorUserId: donor_id,
      bloodbankId: bloodbank_id || null,
      bloodbankUserId: auth.userId,
      bloodType: blood_type || null,
      unitsDonated: Number(units_donated),
      donatedAt: donated_at,
      recordedByUserId: auth.userId,
      source: "walk_in",
      addToInventory: Boolean(add_to_inventory),
      inventoryExpiryDate: expiry_date,
      component,
      plateletCountPreCheck: platelet_count_pre_check,
      hemoglobinPreCheck: hemoglobin_pre_check,
      medicationCheckPassed: medication_check_passed
    });

    return NextResponse.json(
      {
        message: "Donation recorded successfully and thank-you email scheduled",
        donation: result.donation,
        scheduledEmailsCount: result.scheduledEmailsCount,
        nextEligibleAt: result.nextEligibleAt
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Donation registration error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to register donation" },
      { status: error.statusCode || 500 }
    );
  }
}

// Get all donations or filter by donor
export async function GET(req) {
  // Protect route - all authenticated users can view donations
  const auth = await authenticateRole(req);
  if (!auth.success) {
    return NextResponse.json(
      { error: auth.error },
      { status: auth.status }
    );
  }

  await connectDB();
  
  try {
    const { searchParams } = new URL(req.url);
    const donor_id = searchParams.get("donor_id");
    const bloodbank_id = searchParams.get("bloodbank_id");
    
    let query = {};
    
    // Role-based filtering
    if (auth.role === 'user' && donor_id) {
      // Donors can only see their own donations
      query.donor_id = donor_id;
    } else if (auth.role === 'bloodbank_admin' && bloodbank_id) {
      // Blood banks can see donations to their bank
      query.bloodbank_id = bloodbank_id;
    } else if (auth.role === 'hospital') {
      // Hospitals can see all donations (for emergency requests)
      // No additional filtering
    } else {
      // Apply filters if provided
      if (donor_id) query.donor_id = donor_id;
      if (bloodbank_id) query.bloodbank_id = bloodbank_id;
    }
    
    const donations = await Donation.find(query).sort({ donation_date: -1 });
    
    return NextResponse.json({ donations }, { status: 200 });
  } catch (error) {
    console.error("Error fetching donations:", error);
    return NextResponse.json(
      { error: "Failed to fetch donations" },
      { status: 500 }
    );
  }
}