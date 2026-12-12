import { NextResponse } from "next/server";
import { getToken } from 'next-auth/jwt';
import connectDB from "@/db/connectDB.mjs";
import Donor from "@/models/Doner.js";
import { computeNextEligibleAt, eligibilityGapDays, normalizeGender } from "@/lib/donorEligibility.js";

// Update donor critical service settings and profile eligibility settings
export async function PUT(req) {
  try {
    // Get session token
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    const userId = token?.userId || token?.sub;
    
    if (!token || !userId) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    await connectDB();

    const body = await req.json();
    const { is_critical_ready, current_location, gender } = body;

    if (is_critical_ready !== undefined && typeof is_critical_ready !== 'boolean') {
      return NextResponse.json(
        { error: "is_critical_ready must be a boolean" },
        { status: 400 }
      );
    }

    const updateData = {};
    if (typeof is_critical_ready === 'boolean') {
      updateData.is_critical_ready = is_critical_ready;
    }

    if (gender !== undefined) {
      const normalized = normalizeGender(gender);
      if (!normalized) {
        return NextResponse.json(
          { error: "Invalid gender. Must be 'male', 'female', or 'other'" },
          { status: 400 }
        );
      }
      updateData.gender = normalized;
    }

    // Add location if provided
    if (current_location && current_location.coordinates) {
      const [lng, lat] = current_location.coordinates;
      if (lng >= -180 && lng <= 180 && lat >= -90 && lat <= 90) {
        updateData.current_location = {
          type: 'Point',
          coordinates: [lng, lat]
        };
      }
    }

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json(
        { error: "No valid settings provided" },
        { status: 400 }
      );
    }

    const existingDonor = await Donor.findOne({ user_id: userId });
    if (!existingDonor) {
      return NextResponse.json(
        { error: "Donor profile not found" },
        { status: 404 }
      );
    }

    if (updateData.gender !== undefined && existingDonor.gender) {
      return NextResponse.json(
        { error: "Gender has already been set and cannot be changed." },
        { status: 409 }
      );
    }

    if (updateData.gender !== undefined && existingDonor.last_donation_date) {
      updateData.next_eligible_at = computeNextEligibleAt(
        existingDonor.last_donation_date,
        updateData.gender
      );
    }

    const updatedDonor = await Donor.findOneAndUpdate(
      { _id: existingDonor._id },
      updateData,
      { new: true, upsert: false }
    );
    
    return NextResponse.json({ 
      message: "Settings updated successfully",
      is_critical_ready: updatedDonor.is_critical_ready,
      current_location: updatedDonor.current_location,
      gender: updatedDonor.gender || null,
      eligibility_days: eligibilityGapDays(updatedDonor.gender),
      next_eligible_at: updatedDonor.next_eligible_at || null
    }, { status: 200 });
  } catch (error) {
    console.error("Error updating critical service settings:", error);
    return NextResponse.json(
      { error: "Failed to update critical service settings" },
      { status: 500 }
    );
  }
}

// Get donor critical service settings (simplified)
export async function GET(req) {
  try {
    // Get session token
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    const userId = token?.userId || token?.sub;
    
    if (!token || !userId) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    await connectDB();

    const donor = await Donor.findOne({ user_id: userId });
    
    if (!donor) {
      return NextResponse.json({
        error: "Donor profile not found",
        debug: { user_id: userId, email: token.email }
      }, { status: 404 });
    }
    
    return NextResponse.json({
      is_critical_ready: donor.is_critical_ready || false,
      current_location: donor.current_location || { type: 'Point', coordinates: [0, 0] },
      gender: donor.gender || null,
      eligibility_days: eligibilityGapDays(donor.gender)
    }, { status: 200 });
  } catch (error) {
    console.error("Error fetching critical service settings:", error);
    return NextResponse.json(
      { error: "Failed to fetch critical service settings" },
      { status: 500 }
    );
  }
}