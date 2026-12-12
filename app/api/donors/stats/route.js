import { NextResponse } from "next/server";
import { getToken } from 'next-auth/jwt';
import connectDB from "@/db/connectDB.mjs";
import Donor from "@/models/Doner.js";
import { computeNextEligibleAt, eligibilityGapDays } from "@/lib/donorEligibility.js";

// Get donor statistics and recent activity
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
        error: "Donor profile not found"
      }, { status: 404 });
    }

    const eligibilityDays = eligibilityGapDays(donor.gender);
    const nextEligibleAt =
      donor.next_eligible_at ||
      (donor.last_donation_date
        ? computeNextEligibleAt(donor.last_donation_date, donor.gender)
        : null);

    // Calculate stats from donor record
    const stats = {
      totalDonations: donor.total_donations || 0,
      livesSaved: (donor.total_donations || 0) * 3, // Estimate: each donation can save up to 3 lives
      acceptedRequests: donor.accepted_requests || 0,
      recentActivity: donor.recent_activity || [],
      gender: donor.gender || null,
      lastDonationDate: donor.last_donation_date || null,
      nextEligibleAt,
      eligibilityDays
    };

    return NextResponse.json(stats, { status: 200 });
  } catch (error) {
    console.error("Error fetching donor stats:", error);
    return NextResponse.json(
      { error: "Failed to fetch donor stats" },
      { status: 500 }
    );
  }
}