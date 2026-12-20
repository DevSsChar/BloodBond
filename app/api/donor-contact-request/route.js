import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import DonorContactRequest from '@/models/DonorContactRequest';
import User from '@/models/user';
import Doner from '@/models/Doner';
import connectDB from '@/db/connectDB';
import { getCooldownStatus, cooldownMessage } from '@/lib/donorEligibility.js';
import { auditDonorAccess } from '@/lib/audit.js';
import { getFeatureFlags } from '@/lib/featureFlags.js';
import { maskContactRequest, viewerSeesDonorDetails } from '@/lib/donorMasking.js';

export async function POST(request) {
  try {
    await connectDB();
    const session = await getServerSession();
    
    if (!session?.user?.email) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const { donorId, bloodType, urgencyLevel, message } = await request.json();

    // Get requester details
    const requester = await User.findOne({ email: session.user.email });
    if (!requester) {
      return NextResponse.json(
        { error: 'User not found' },
        { status: 404 }
      );
    }

    // Check if donor exists
    const donor = await Doner.findById(donorId);
    if (!donor) {
      return NextResponse.json(
        { error: 'Donor not found' },
        { status: 404 }
      );
    }

    // Enforce post-donation recovery period (90 days male / 120 days female & other)
    const cooldown = getCooldownStatus(donor);
    if (cooldown.inCooldown) {
      return NextResponse.json(
        {
          error: cooldownMessage(cooldown),
          code: 'DONOR_IN_COOLDOWN',
          nextEligibleAt: cooldown.nextEligibleAt
        },
        { status: 409 }
      );
    }

    // Check if there's already a pending request to this donor
    const existingRequest = await DonorContactRequest.findOne({
      requesterId: requester._id,
      donorId: donorId,
      status: 'pending'
    });

    if (existingRequest) {
      return NextResponse.json(
        { error: 'You already have a pending request to this donor' },
        { status: 400 }
      );
    }

    // Create new contact request
    const contactRequest = new DonorContactRequest({
      requesterId: requester._id,
      donorId: donorId,
      bloodType: bloodType,
      urgencyLevel: urgencyLevel || 'Medium',
      message: message
    });

    await contactRequest.save();

    // Record that this requester contacted the donor. If it cannot be recorded, undo the request.
    try {
      await auditDonorAccess({
        action: 'donor_contacted',
        user: requester,
        donorIds: [donor._id],
        meta: { where: 'contact_request' }
      });
    } catch (auditError) {
      console.error('Audit write failed for contact request:', auditError.message);
      await DonorContactRequest.deleteOne({ _id: contactRequest._id });
      return NextResponse.json(
        { error: 'Could not record this contact. Please try again.' },
        { status: 503 }
      );
    }

    return NextResponse.json({
      message: 'Contact request sent successfully',
      requestId: contactRequest._id
    });

  } catch (error) {
    console.error('Error creating donor contact request:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function GET(request) {
  try {
    await connectDB();
    const session = await getServerSession();
    
    if (!session?.user?.email) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const donorId = searchParams.get('donorId');
    const type = searchParams.get('type'); // 'sent' or 'received'

    const user = await User.findOne({ email: session.user.email });
    if (!user) {
      return NextResponse.json(
        { error: 'User not found' },
        { status: 404 }
      );
    }

    let query = {};
    
    if (type === 'received') {
      // Get requests received by this donor
      const donor = await Doner.findOne({ user_id: user._id });
      if (!donor) {
        return NextResponse.json({ 
          requests: [],
          pendingRequests: [],
          acceptedRequests: [],
          rejectedRequests: []
        });
      }
      
      // Get requests grouped by status (including SDP 24h standby)
      const [pendingRequests, acceptedRequests, standbyRequests, rejectedRequests, completedRequests] = await Promise.all([
        DonorContactRequest.find({ donorId: donor._id, status: 'pending' })
          .populate('requesterId', 'name email')
          .sort({ createdAt: -1 }),
        DonorContactRequest.find({ donorId: donor._id, status: 'accepted' })
          .populate('requesterId', 'name email')
          .sort({ responseDate: -1 }),
        DonorContactRequest.find({ donorId: donor._id, status: 'standby' })
          .populate('requesterId', 'name email')
          .sort({ responseDate: -1 }),
        DonorContactRequest.find({ donorId: donor._id, status: 'rejected' })
          .populate('requesterId', 'name email')
          .sort({ responseDate: -1 }),
        DonorContactRequest.find({ donorId: donor._id, status: 'completed' })
          .populate('requesterId', 'name email')
          .sort({ completedAt: -1 })
      ]);
      
      // Combine all requests for backward compatibility with requests array
      const allRequests = [
        ...pendingRequests,
        ...acceptedRequests,
        ...standbyRequests,
        ...completedRequests,
        ...rejectedRequests
      ].sort((a, b) => 
        // Sort by most recent date (created or responded)
        new Date(b.completedAt || b.responseDate || b.createdAt) - new Date(a.completedAt || a.responseDate || a.createdAt)
      );
      
      return NextResponse.json({ 
        requests: allRequests,
        pendingRequests,
        acceptedRequests,
        standbyRequests,
        rejectedRequests,
        completedRequests
      });
      
    } else if (donorId) {
      // Get specific request status for a donor
      query = {
        requesterId: user._id,
        donorId: donorId,
        status: 'pending'
      };
    } else {
      // Get all requests sent by this user
      query.requesterId = user._id;
    }

    // With masking on, everyone except banks sees only the donor's blood type, so there is nothing to record for them.
    const masking = getFeatureFlags().donorMaskingEnabled && !viewerSeesDonorDetails(user.role);

    const requests = await DonorContactRequest.find(query)
      .populate('requesterId', 'name email')
      .populate('donorId', masking ? 'blood_type' : 'name email mobile_number blood_type')
      .sort({ createdAt: -1 });

    // The requester is shown each donor's mobile number here. Record it, and show nothing if it cannot be recorded.
    try {
      if (!masking) await auditDonorAccess({
        action: 'donor_details_viewed',
        user,
        donorIds: requests.map((r) => r.donorId?._id).filter(Boolean),
        meta: { where: 'contact_requests_sent' }
      });
    } catch (auditError) {
      console.error('Audit write failed for sent contact requests:', auditError.message);
      return NextResponse.json(
        { error: 'Could not record access to donor details. Please try again.' },
        { status: 503 }
      );
    }

    return NextResponse.json({
      requests: masking ? requests.map((r) => maskContactRequest(r, user.role)) : requests
    });

  } catch (error) {
    console.error('Error fetching donor contact requests:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}