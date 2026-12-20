import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/app/api/auth-config.js';
import DonorContactRequest from '@/models/DonorContactRequest';
import HospitalRequest from '@/models/HospitalRequest.js';
import InAppNotification from '@/models/InAppNotification.js';
import User from '@/models/user';
import Doner from '@/models/Doner';
import connectDB from '@/db/connectDB';
import { getCooldownStatus, cooldownMessage } from '@/lib/donorEligibility.js';
import { STANDBY_HOURS, isApheresisEligible } from '@/lib/platelets.js';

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

    // Find the pending request first so SDP apheresis checks use NBTC 2017 instead of 90/120d whole-blood cooldown.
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

    if (action === 'accept') {
      if (contactRequest.component === 'sdp') {
        const aph = isApheresisEligible(donor, {
          lastApheresisAt: donor.last_apheresis_at || null,
          lastWholeBloodAt: donor.last_donation_date || null
        });
        if (!aph.eligible) {
          return NextResponse.json(
            {
              error: aph.reasons.join('; '),
              code: 'APHERESIS_INELIGIBLE',
              nextEligibleAt: aph.nextEligibleAt
            },
            { status: 409 }
          );
        }
      } else {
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
    }

    let standby = false;
    if (action === 'accept' && contactRequest.component === 'sdp' && contactRequest.hospitalRequestId) {
      // Atomic slot lock: first donor to say Yes claims assigned_donor_id; subsequent donors move to 24h standby.
      const claimed = await HospitalRequest.findOneAndUpdate(
        { _id: contactRequest.hospitalRequestId, assigned_donor_id: null },
        { $set: { assigned_donor_id: donor._id } },
        { new: true }
      );
      standby = !claimed;
    }

    const now = new Date();
    if (standby) {
      const standbyUntil = new Date(now.getTime() + STANDBY_HOURS * 60 * 60 * 1000);
      contactRequest.status = 'standby';
      contactRequest.standby_until = standbyUntil;
      contactRequest.expiresAt = standbyUntil;
      contactRequest.responseDate = now;
      await contactRequest.save();

      await InAppNotification.create({
        user_id: user._id,
        type: 'sdp_standby',
        title: 'Thank you — you are on standby (24h)',
        message: 'Another donor confirmed first. Thank you for stepping up — we will keep you on standby for the next 24 hours in case they cannot donate.',
        send_date: now,
        metadata: { contactRequestId: contactRequest._id, hospitalRequestId: contactRequest.hospitalRequestId }
      }).catch((err) => console.error('standby notify', err.message));

      return NextResponse.json({
        message: 'Thank you! Another donor confirmed first, so you are on standby for 24 hours.',
        status: 'standby',
        request: contactRequest
      });
    }

    contactRequest.status = action === 'accept' ? 'accepted' : 'rejected';
    contactRequest.responseDate = now;
    // Clear TTL expiration once responded so accepted/rejected records are preserved for audit
    contactRequest.expiresAt = null;
    
    await contactRequest.save();

    return NextResponse.json({
      message: `Request ${action}ed successfully`,
      status: contactRequest.status,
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