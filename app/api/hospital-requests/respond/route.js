import connectDB from '@/db/connectDB.mjs';
import BloodBank from '@/models/BloodBank.js';
import BloodInventory from '@/models/BloodInventory.js';
import HospitalInventory from '@/models/HospitalInventory.js';
import HospitalInventoryLog from '@/models/HospitalInventoryLog.js';
import HospitalRequest from '@/models/HospitalRequest.js';
import Donor from '@/models/Doner.js';
import InAppNotification from '@/models/InAppNotification.js';
import User from '@/models/user.js';
import { getServerSession } from 'next-auth/next';
import { NextResponse } from 'next/server';
import { authOptions } from '../../auth/[...nextauth]/route.js';
import { syncUnitsReportedFromInventory } from '@/lib/bloodbankStock.js';
import { enqueueInventoryNudge } from '@/lib/inventoryNudge.js';
import { PLATELET_STORAGE_NOTE, isPlateletComponent, validateSdpCharge } from '@/lib/platelets.js';

export async function POST(req) {
  try {
    await connectDB();
    
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const userId = session.user.id;
    const user = await User.findById(userId);
    
    if (!user || user.role !== 'bloodbank_admin') {
      return NextResponse.json({ error: 'Access denied. Blood bank admin role required.' }, { status: 403 });
    }

    const { request_id, action, message, charge_inr = null } = await req.json();

    if (!request_id || !action || !['accepted', 'rejected'].includes(action)) {
      return NextResponse.json({ 
        error: 'Missing required fields or invalid action' 
      }, { status: 400 });
    }

    // Find the request (don't populate bloodbank_id yet to handle both User ID and BloodBank ID cases)
    const hospitalRequest = await HospitalRequest.findById(request_id)
      .populate('hospital_id', 'name email');

    if (!hospitalRequest) {
      return NextResponse.json({ error: 'Request not found' }, { status: 404 });
    }

    // Check if request is still pending
    if (hospitalRequest.status !== 'pending') {
      return NextResponse.json({ 
        error: `Request has already been ${hospitalRequest.status}` 
      }, { status: 400 });
    }

    // Verify this blood bank can respond to this request (for both accepted and rejected)
    const currentUserBloodBank = await BloodBank.findOne({ user_id: userId });
    if (!currentUserBloodBank) {
      return NextResponse.json({ 
        error: 'Blood bank profile not found' 
      }, { status: 404 });
    }

    // The hospital request might have bloodbank_id as either User ID or BloodBank ID
    const requestedBloodBank = await BloodBank.findOne({
      $or: [
        { _id: hospitalRequest.bloodbank_id },
        { user_id: hospitalRequest.bloodbank_id }
      ]
    });
    
    if (!requestedBloodBank || requestedBloodBank._id.toString() !== currentUserBloodBank._id.toString()) {
      return NextResponse.json({ 
        error: 'This request is not assigned to your blood bank' 
      }, { status: 403 });
    }

    // Update request status
    hospitalRequest.status = action;
    hospitalRequest.response_message = message;
    hospitalRequest.responded_by = userId;
    hospitalRequest.responded_at = new Date();

    if (action === 'accepted') {
      const reqComponent = hospitalRequest.component || 'whole_blood';
      const isPlatelet = isPlateletComponent(reqComponent);

      // Enforce the Rs. 11,000 regulatory cap server-side for SDP.
      if (reqComponent === 'sdp' && charge_inr !== null && charge_inr !== undefined && charge_inr !== '') {
        const chargeCheck = validateSdpCharge(charge_inr);
        if (!chargeCheck.ok) {
          return NextResponse.json({ error: chargeCheck.error }, { status: 400 });
        }
        hospitalRequest.charge_inr = chargeCheck.value;
      }

      const inventoryFilter = {
        bloodbank_id: currentUserBloodBank._id,
        blood_type: hospitalRequest.blood_type,
        units_available: { $gte: hospitalRequest.units_requested }
      };
      if (isPlatelet) {
        inventoryFilter.component = reqComponent;
        inventoryFilter.expiry_date = { $gt: new Date() };
      }

      const bloodInventory = await BloodInventory.findOne(inventoryFilter);

      // Also check if there's any inventory for this blood type (regardless of units)
      const anyInventory = await BloodInventory.findOne({
        bloodbank_id: currentUserBloodBank._id,
        blood_type: hospitalRequest.blood_type,
        ...(isPlatelet ? { component: reqComponent, expiry_date: { $gt: new Date() } } : {})
      });

      if (!bloodInventory) {
        const availableUnits = anyInventory ? anyInventory.units_available : 0;
        return NextResponse.json({ 
          error: `Insufficient blood units available in inventory. Available: ${availableUnits} units, Requested: ${hospitalRequest.units_requested} units` 
        }, { status: 400 });
      }

      // Reduce blood bank inventory (save first so rollback below stays safe; delete at 0 after success)
      const depletedLotId =
        bloodInventory.units_available - hospitalRequest.units_requested <= 0
          ? bloodInventory._id
          : null;
      bloodInventory.units_available -= hospitalRequest.units_requested;
      await bloodInventory.save();

      // If request type is inventory (not patient), add to hospital inventory
      if (hospitalRequest.request_type === 'inventory') {
        try {
          // Check if hospital inventory item exists
          let hospitalInventory = await HospitalInventory.findOne({
            hospital_id: hospitalRequest.hospital_id._id,
            blood_type: hospitalRequest.blood_type,
            source: { $ne: 'transfer' } // a transferred lot keeps its own expiry date
          });

          if (hospitalInventory) {
            // Update existing inventory
            const oldUnits = hospitalInventory.units_available;
            hospitalInventory.units_available += hospitalRequest.units_requested;
            hospitalInventory.last_updated = new Date();
            await hospitalInventory.save();

            // Log the inventory change
            await new HospitalInventoryLog({
              hospital_id: hospitalRequest.hospital_id._id,
              inventory_item_id: hospitalInventory._id,
              action: 'received',
              units_changed: hospitalRequest.units_requested,
              units_before: oldUnits,
              units_after: hospitalInventory.units_available,
              blood_type: hospitalRequest.blood_type,
              notes: `Received from blood bank`,
              performed_by: userId,
              reference_id: hospitalRequest._id
            }).save();
          } else {
            // Create new inventory item
            hospitalInventory = new HospitalInventory({
              hospital_id: hospitalRequest.hospital_id._id,
              blood_type: hospitalRequest.blood_type,
              units_available: hospitalRequest.units_requested,
              expiry_date: new Date(Date.now() + 42 * 24 * 60 * 60 * 1000), // 42 days from now
              batch_number: `BB-${Date.now()}`,
              minimum_stock_level: 5,
              maximum_capacity: 100
            });
            await hospitalInventory.save();

            // Log the inventory creation
            await new HospitalInventoryLog({
              hospital_id: hospitalRequest.hospital_id._id,
              inventory_item_id: hospitalInventory._id,
              action: 'received',
              units_changed: hospitalRequest.units_requested,
              units_before: 0,
              units_after: hospitalRequest.units_requested,
              blood_type: hospitalRequest.blood_type,
              notes: `Initial stock from blood bank`,
              performed_by: userId,
              reference_id: hospitalRequest._id
            }).save();
          }
        } catch (inventoryError) {
          console.error('Error updating hospital inventory:', inventoryError);
          // Rollback blood bank inventory change
          bloodInventory.units_available += hospitalRequest.units_requested;
          await bloodInventory.save();
          
          return NextResponse.json({ 
            error: 'Failed to update hospital inventory' 
          }, { status: 500 });
        }
      }

      if (depletedLotId) {
        await BloodInventory.deleteOne({ _id: depletedLotId });
      }

      hospitalRequest.status = 'fulfilled';
      if (isPlatelet) {
        hospitalRequest.transport_note = PLATELET_STORAGE_NOTE;
        hospitalRequest.issued_at = new Date();
      }

      if (hospitalRequest.assigned_donor_id) {
        Donor.findById(hospitalRequest.assigned_donor_id)
          .select('user_id')
          .then((assignedDonor) => {
            if (!assignedDonor?.user_id) return null;
            return InAppNotification.create({
              user_id: assignedDonor.user_id,
              type: 'platelet_impact_alert',
              title: 'Your platelet donation was issued',
              message: `Your ${hospitalRequest.blood_type} SDP unit has been issued to a patient in need. Thank you for saving a life!`,
              send_date: new Date(),
              metadata: { hospitalRequestId: hospitalRequest._id }
            });
          })
          .catch((err) => console.error('impact alert notify', err.message));
      }

      Promise.resolve()
        .then(async () => {
          await syncUnitsReportedFromInventory(currentUserBloodBank._id);
          await enqueueInventoryNudge({
            bloodbankId: currentUserBloodBank._id,
            reason: 'inventory_event',
            contextBloodType: hospitalRequest.blood_type
          });
        })
        .catch((err) => console.error('inventory event nudge', err.message));
    }

    await hospitalRequest.save();

    return NextResponse.json({
      success: true,
      message: `Request ${action} successfully`,
      request: hospitalRequest
    });

  } catch (error) {
    console.error('Error responding to hospital request:', error);
    return NextResponse.json({ 
      error: 'Failed to respond to request',
      details: error.message 
    }, { status: 500 });
  }
}
