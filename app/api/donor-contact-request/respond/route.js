import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/app/api/auth-config.js';
import DonorContactRequest from '@/models/DonorContactRequest';
import User from '@/models/user';
import Doner from '@/models/Doner';
import connectDB from '@/db/connectDB';
import { getCooldownStatus, cooldownMessage } from '@/lib/donorEligibility.js';

export async function PATCH(request) {
  try {
    await connectDB();
    const session = await getServerSession(authOptions);
    
    if (!session?.user?.email) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const { requestId, action } = await request.json(); // action: 'accept' or 'reject'

    if (!['accept', 'reject'].includes(action)) {
      return NextResponse.json(
        { error: 'Invalid action' },
        { status: 400 }
      );
    }

    // Get user details
    const user = await User.findOne({ email: session.user.email });
    if (!user) {
      return NextResponse.json(
        { error: 'User not found' },
        { status: 404 }
      );
    }

    // Get donor profile
    const donor = await Doner.findOne({ user_id: user._id });
    if (!donor) {
      return NextResponse.json(
        { error: 'Donor profile not found' },
        { status: 404 }
      );
    }

    // A donor in the recovery period cannot accept new donation requests (declining is always allowed)
    if (action === 'accept') {
      const cooldown = getCooldownStatus(donor);
      if (cooldown.inCooldown) {
        return NextResponse.json(
          {
            error: cooldownMessage(cooldown, 'You', 'are'),
            code: 'DONOR_IN_COOLDOWN',
            nextEligibleAt: cooldown.nextEligibleAt
          },
          { status: 409 }
        );
      }
    }

    // Find and update the request
    const contactRequest = await DonorContactRequest.findOne({
      _id: requestId,
      donorId: donor._id,
      status: 'pending'
    });

    if (!contactRequest) {
      return NextResponse.json(
        { error: 'Request not found or already responded' },
        { status: 404 }
      );
    }

    contactRequest.status = action === 'accept' ? 'accepted' : 'rejected';
    contactRequest.responseDate = new Date();
    // Clear TTL expiration once responded so accepted/rejected records are preserved for audit
    contactRequest.expiresAt = null;
    
    await contactRequest.save();

    return NextResponse.json({
      message: `Request ${action}ed successfully`,
      request: contactRequest
    });

  } catch (error) {
    console.error('Error responding to donor contact request:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}