import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import BloodRequest from "@/models/BloodRequest.js";
import HospitalRequest from "@/models/HospitalRequest.js";
import User from "@/models/user.js";
import BloodBank from "@/models/BloodBank.js";
import "@/models/Doner.js"; // registers the "Donor" model used by populate(replacement_donor_id)
import { getToken } from "next-auth/jwt";
import { getFeatureFlags } from "@/lib/featureFlags.js";
import { rateLimited } from "@/lib/abuseGuard.js";
import { trackingView, emergencyCheckView } from "@/lib/donorMasking.js";
import { buildTrackingProjection } from "@/lib/requestTracking.js";

export async function GET(req) {
  try {
    await connectDB();
    
    const { searchParams } = new URL(req.url);
    const email = searchParams.get("email");
    const id = searchParams.get("id");
    const userOnly = searchParams.get("userOnly") === "true"; // Flag to get only user's requests
    const checkEmergency = searchParams.get("checkEmergency") === "true"; // Flag to check if user has emergency requests
    const lang = searchParams.get("lang");
    
    // Get JWT token to check if user is authenticated
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });

    const flags = getFeatureFlags();
    // With masking on, every branch returns tracking information only (no donor, requester, attendant,
    // emergency or location details), and anonymous lookups are rate limited.
    const masking = flags.donorMaskingEnabled;
    const view = (r) => {
      if (flags.intuitiveTrackingEnabled) return buildTrackingProjection(r, { lang, maskPii: masking });
      return masking ? trackingView(r) : r;
    };
    if (masking && !token) {
      const wait = await rateLimited(req, "track-request", 30, 60 * 60 * 1000);
      if (wait) {
        return NextResponse.json(
          { error: `Too many lookups. Please try again in ${wait} seconds.` },
          { status: 429 }
        );
      }
    }
    
    // If userOnly is true, get requests based on user's email (from their account)
    if (userOnly && token && token.userId) {
      const user = await User.findById(token.userId);
      if (!user) {
        return NextResponse.json(
          { error: "User not found" },
          { status: 404 }
        );
      }

      // Get all requests made with this user's email address
      const userRequests = await BloodRequest.find({
        $or: [
          { requested_by_user: user._id },
          { requested_by_hospital: user._id },
          { emergency_requester_email: user.email }
        ]
      })
      .select('-slip_data -slip_flags -slip_id -verification_id -requester_verified_mobile')
      .populate('requested_by_user', 'name email mobile_number')
      .populate('requested_by_hospital', 'name email mobile_number')
      .populate('bloodbank_id', 'name address contact_number email')
      .populate({
        path: 'replacement_donor_id',
        populate: { path: 'user_id', select: 'name email mobile_number' }
      })
      .sort({ requested_date: -1 });

      // Check if any request is fulfilled
      const hasFulfilledRequest = userRequests.some(req => req.status === 'accepted');
      
      if (hasFulfilledRequest) {
        // Show all fulfilled requests
        const fulfilledRequests = userRequests.filter(req => req.status === 'accepted').map(view);
        return NextResponse.json({ 
          requests: fulfilledRequests, 
          type: 'fulfilled',
          message: 'Showing all your fulfilled requests'
        }, { status: 200 });
      } else {
        // Show only active (pending) requests
        const activeRequests = userRequests.filter(req => req.status === 'pending' || req.status === 'shortage_pending').map(view);
        return NextResponse.json({ 
          requests: activeRequests, 
          type: 'active',
          message: activeRequests.length > 0 ? 'Showing your active requests' : 'No active requests found'
        }, { status: 200 });
      }
    }

    // Quick emergency check for navbar
    if (checkEmergency && email) {
      const user = await User.findOne({ email: email.toLowerCase() });
      
      let emergencyQuery = {};
      if (user) {
        // User exists, check their requests
        emergencyQuery.$or = [
          { requested_by_user: user._id, request_type: 'emergency' },
          { requested_by_hospital: user._id, request_type: 'emergency' },
          { emergency_requester_email: email.toLowerCase(), request_type: 'emergency' }
        ];
      } else {
        // No user found, check emergency requests only
        emergencyQuery = {
          emergency_requester_email: email.toLowerCase(),
          request_type: 'emergency'
        };
      }
      
      const emergencyRequests = await BloodRequest.find(emergencyQuery)
        .select('-slip_data -slip_flags -slip_id -verification_id -requester_verified_mobile');
      return NextResponse.json({ 
        requests: masking ? emergencyRequests.map(emergencyCheckView) : emergencyRequests,
        hasEmergencyRequests: emergencyRequests.length > 0
      }, { status: 200 });
    }
    
    // Search logic for manual email/ID search
    if (!email && !id) {
      return NextResponse.json(
        { error: "Email or request ID is required" },
        { status: 400 }
      );
    }

    let query = {};
    let searchByEmail = false;
    
    if (email) {
      searchByEmail = true;
      // Search by email - check both logged-in users and emergency requests
      const user = await User.findOne({ email: email.toLowerCase() });
      
      if (user) {
        // User exists, find their requests
        query.$or = [
          { requested_by_user: user._id },
          { requested_by_hospital: user._id },
          { emergency_requester_email: email.toLowerCase() }
        ];
      } else {
        // No user found, search emergency requests only
        query.emergency_requester_email = email.toLowerCase();
      }
    } else if (id) {
      // Search by request ID - return single request
      query._id = id;
    }
    
    if (searchByEmail) {
      // For email search, get all requests for that email
      const allRequests = await BloodRequest.find(query)
        .select('-slip_data -slip_flags -slip_id -verification_id -requester_verified_mobile')
        .populate('requested_by_user', 'name email mobile_number')
        .populate('requested_by_hospital', 'name email mobile_number')
        .populate('bloodbank_id', 'name address contact_number email')
        .populate({
          path: 'replacement_donor_id',
          populate: { path: 'user_id', select: 'name email mobile_number' }
        })
        .sort({ requested_date: -1 });

      if (!allRequests || allRequests.length === 0) {
        return NextResponse.json(
          { requests: [], message: "No requests found for this email" },
          { status: 200 }
        );
      }

      // Check if any request is fulfilled
      const hasFulfilledRequest = allRequests.some(req => req.status === 'accepted');
      
      if (hasFulfilledRequest) {
        // Show all fulfilled requests
        const fulfilledRequests = allRequests.filter(req => req.status === 'accepted').map(view);
        return NextResponse.json({ 
          requests: fulfilledRequests, 
          type: 'fulfilled',
          message: 'Showing all fulfilled requests for this email'
        }, { status: 200 });
      } else {
        // Show only active (pending) requests
        const activeRequests = allRequests.filter(req => req.status === 'pending' || req.status === 'shortage_pending').map(view);
        return NextResponse.json({ 
          requests: activeRequests, 
          type: 'active',
          message: activeRequests.length > 0 ? 'Showing active requests for this email' : 'No active requests found for this email'
        }, { status: 200 });
      }
    } else {
      // For ID search, return single request
      const request = await BloodRequest.findOne(query)
        .select('-slip_data -slip_flags -slip_id -verification_id -requester_verified_mobile')
        .populate('requested_by_user', 'name email mobile_number')
        .populate('requested_by_hospital', 'name email mobile_number')
        .populate('bloodbank_id', 'name address contact_number email')
        .populate({
          path: 'replacement_donor_id',
          populate: { path: 'user_id', select: 'name email mobile_number' }
        })
        .sort({ requested_date: -1 });

      if (!request) {
        // Fallback: allow tracking hospital-confirmed platelet (RDP/SDP) requests by HospitalRequest ID.
        const hReq = await HospitalRequest.findById(id)
          .populate('matched_centre_id', 'name address contact_number')
          .populate('bloodbank_id', 'name email');

        if (!hReq) {
          return NextResponse.json(
            { error: "Request not found" },
            { status: 404 }
          );
        }

        const bank = hReq.matched_centre_id || (await BloodBank.findOne({
          $or: [{ _id: hReq.bloodbank_id?._id || hReq.bloodbank_id }, { user_id: hReq.bloodbank_id?._id || hReq.bloodbank_id }]
        }).select('name address contact_number'));

        const mapped = {
          _id: hReq._id,
          blood_type: hReq.blood_type,
          component: hReq.component || 'whole_blood',
          needed_by: hReq.needed_by || null,
          charge_inr: hReq.charge_inr ?? null,
          transport_note: hReq.transport_note || null,
          issued_at: hReq.issued_at || null,
          units_required: hReq.units_requested,
          request_type: hReq.request_type,
          status: hReq.status === 'fulfilled' ? 'accepted' : hReq.status,
          requested_date: hReq.created_at,
          fulfilled_date: hReq.issued_at || hReq.responded_at || null,
          rejection_reason: hReq.status === 'rejected' ? hReq.response_message : null,
          replacement_assignment_status: hReq.assigned_donor_id ? 'assigned' : 'not_required',
          replacement_donor_id: hReq.assigned_donor_id ? { blood_type: hReq.blood_type } : null,
          bloodbank_id: bank
            ? { name: bank.name, address: bank.address, contact_number: bank.contact_number, email: hReq.bloodbank_id?.email || null }
            : null
        };

        return NextResponse.json({ request: view(mapped) }, { status: 200 });
      }

      return NextResponse.json({ request: view(request) }, { status: 200 });
    }
  } catch (error) {
    console.error("Error tracking blood request:", error);
    return NextResponse.json(
      { error: "Failed to track blood request" },
      { status: 500 }
    );
  }
}
