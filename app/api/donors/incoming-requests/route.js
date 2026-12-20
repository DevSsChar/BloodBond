import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import Donor from "@/models/Doner.js";
import DonorContactRequest from "@/models/DonorContactRequest.js";
import DisasterDonorWave from "@/models/DisasterDonorWave.js";
import User from "@/models/user.js";
import { getToken } from "next-auth/jwt";

export async function GET(req) {
  try {
    await connectDB();
    
    // Get the JWT token to identify the current user
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    
    if (!token || !token.userId) {
      return NextResponse.json(
        { error: "Unauthorized - No valid session" },
        { status: 401 }
      );
    }

    // Find the donor profile for this user
    const donor = await Donor.findOne({ user_id: token.userId });
    
    if (!donor) {
      return NextResponse.json(
        { error: "Donor profile not found" },
        { status: 404 }
      );
    }

    console.log("🔵 Fetching requests for donor:", donor._id);

    // Fetch DonorContactRequests made to this specific donor grouped by status
    const [pendingRequests, acceptedRequests, rejectedRequests] = await Promise.all([
      DonorContactRequest.find({
        donorId: donor._id,
        status: 'pending',
        expiresAt: { $gt: new Date() } // Only non-expired requests
      })
      .populate('requesterId', 'name email role')
      .sort({ requestDate: -1 })
      .lean(),
      
      DonorContactRequest.find({
        donorId: donor._id,
        status: 'accepted'
      })
      .populate('requesterId', 'name email role')
      .sort({ responseDate: -1 })
      .lean(),
      
      DonorContactRequest.find({
        donorId: donor._id,
        status: 'rejected'
      })
      .populate('requesterId', 'name email role')
      .sort({ responseDate: -1 })
      .lean()
    ]);

    console.log("🔵 Found requests - Pending:", pendingRequests.length, "Accepted:", acceptedRequests.length, "Rejected:", rejectedRequests.length);

    // Transform function for requests
    const transformRequest = (request) => ({
      _id: request._id,
      type: 'donor_contact_request',
      blood_type: request.bloodType,
      urgency: request.urgencyLevel.toLowerCase(),
      message: request.message,
      requester_name: request.requesterId?.name,
      requester_email: request.requesterId?.email,
      requester_role: request.requesterId?.role,
      contact_email: request.requesterId?.email,
      created_at: request.requestDate,
      expires_at: request.expiresAt,
      responded_at: request.responseDate,
      status: request.status,
      distance: 0 // Not applicable for direct requests
    });

    const transformedPending = pendingRequests.map(transformRequest);
    const transformedAccepted = acceptedRequests.map(transformRequest);
    const transformedRejected = rejectedRequests.map(transformRequest);

    // Include sent Disaster Mode donor waves targeting this donor inside Incoming Requests
    const disasterWaves = await DisasterDonorWave.find({
      status: "sent",
      "donors.user_id": token.userId
    }).sort({ sent_at: -1 }).lean();

    for (const wave of disasterWaves) {
      const me = (wave.donors || []).find((d) => String(d.user_id) === String(token.userId));
      const item = {
        _id: wave._id,
        type: "disaster_donor_wave",
        blood_type: wave.blood_type,
        urgency: "critical",
        message: `DISASTER MODE: ${wave.blood_bank_name} critically needs ${wave.blood_type} donors within ${wave.radius_km || 25} km.`,
        requester_name: wave.blood_bank_name,
        requester_role: "bloodbank_admin",
        created_at: wave.sent_at || wave.createdAt,
        status: me?.status || "notified",
        distance: 0
      };
      if (me?.status === "arrived" || me?.status === "donated") {
        transformedAccepted.unshift({ ...item, status: "accepted" });
      } else {
        transformedPending.unshift(item);
      }
    }

    console.log("✅ Transformed requests - Pending:", transformedPending.length, "Accepted:", transformedAccepted.length, "Rejected:", transformedRejected.length);

    return NextResponse.json({
      success: true,
      requests: transformedPending, // For backwards compatibility
      pendingRequests: transformedPending,
      acceptedRequests: transformedAccepted,
      rejectedRequests: transformedRejected
    });

  } catch (error) {
    console.error("❌ Error fetching incoming requests:", error);
    return NextResponse.json(
      { error: "Failed to fetch incoming requests", details: error.message },
      { status: 500 }
    );
  }
}