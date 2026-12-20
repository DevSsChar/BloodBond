import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import BloodInventory from "@/models/BloodInventory.js";
import BloodBank from "@/models/BloodBank.js";
import User from "@/models/user.js";
import { getToken } from "next-auth/jwt";
import { syncUnitsReportedFromInventory } from "@/lib/bloodbankStock.js";
import { enqueueInventoryNudge } from "@/lib/inventoryNudge.js";
import {
  DEFAULT_DONOR_RADIUS_KM,
  MAX_SDP_CHARGE_INR,
  PLATELET_STORAGE_NOTE,
  defaultExpiryForComponent,
  isPlateletComponent,
  normalizeComponent,
  validateSdpCharge
} from "@/lib/platelets.js";

function afterStockWrite(bloodbankId, bloodType) {
  Promise.resolve()
    .then(async () => {
      await syncUnitsReportedFromInventory(bloodbankId);
      await enqueueInventoryNudge({
        bloodbankId,
        reason: "inventory_event",
        contextBloodType: bloodType || null
      });
    })
    .catch((err) => console.error("inventory nudge", err.message));
}

export async function POST(req) {
  try {
    await connectDB();
    
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = token.userId || token.sub;
    
    // Find blood bank profile for this user
    const bloodBank = await BloodBank.findOne({ user_id: userId });
    if (!bloodBank) {
      return NextResponse.json({ error: 'Blood bank profile not found' }, { status: 404 });
    }

    const data = await req.json();
    const { blood_type, units_available, expiry_date, component = "whole_blood" } = data;
    const normalizedComponent = normalizeComponent(component);
    if (!normalizedComponent) {
      return NextResponse.json({ error: "Invalid component. Use whole_blood, rdp, or sdp." }, { status: 400 });
    }

    const effectiveExpiry = expiry_date
      ? new Date(expiry_date)
      : isPlateletComponent(normalizedComponent)
        ? defaultExpiryForComponent(normalizedComponent)
        : null;

    // Validate required fields
    if (!blood_type || units_available === undefined || !effectiveExpiry) {
      return NextResponse.json({ 
        error: 'Missing required fields: blood_type, units_available, expiry_date' 
      }, { status: 400 });
    }

    // Validate units is a non-negative number
    if (units_available < 0) {
      return NextResponse.json({ error: "Units available must be a non-negative number" }, { status: 400 });
    }

    // Validate expiry date is in the future
    const expiryDateObj = new Date(effectiveExpiry);
    if (isNaN(expiryDateObj) || expiryDateObj <= new Date()) {
      return NextResponse.json({ error: "Expiry date must be a valid future date" }, { status: 400 });
    }

    // Create new inventory item
    const inventoryItem = await BloodInventory.create({
      bloodbank_id: bloodBank._id,
      blood_type,
      component: normalizedComponent,
      storage_note: isPlateletComponent(normalizedComponent) ? PLATELET_STORAGE_NOTE : null,
      units_available: parseInt(units_available),
      expiry_date: expiryDateObj
    });

    afterStockWrite(bloodBank._id, blood_type);

    return NextResponse.json({
      success: true,
      message: 'Inventory item added successfully',
      item: inventoryItem
    });

  } catch (error) {
    console.error("Error adding inventory item:", error);
    return NextResponse.json({ error: 'Failed to add inventory item' }, { status: 500 });
  }
}

// GET - Fetch inventory for blood bank
export async function GET(req) {
  try {
    await connectDB();
    
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) {
      console.log('GET /api/inventory - No token found');
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = token.userId || token.sub;
    console.log('GET /api/inventory - User ID:', userId);
    
    // Find blood bank profile for this user
    const bloodBank = await BloodBank.findOne({ user_id: userId });
    if (!bloodBank) {
      console.log('GET /api/inventory - No blood bank profile found for user:', userId);
      // Return empty inventory instead of error to handle gracefully
      return NextResponse.json({
        success: true,
        inventory: [],
        totalUnits: 0,
        message: 'No blood bank profile found. Please complete your blood bank registration.'
      });
    }

    console.log('GET /api/inventory - Blood bank found:', bloodBank._id);

    // Auto-remove depleted lots (0 units), then return remaining stock
    await BloodInventory.deleteMany({ bloodbank_id: bloodBank._id, units_available: { $lte: 0 } });
    const inventory = await BloodInventory.find({ bloodbank_id: bloodBank._id, units_available: { $gt: 0 } })
      .sort({ blood_type: 1, expiry_date: 1 });

    console.log('GET /api/inventory - Found', inventory.length, 'inventory items');

    return NextResponse.json({
      success: true,
      inventory: inventory,
      totalUnits: inventory.reduce((sum, item) => sum + item.units_available, 0),
      apheresis: {
        has_apheresis_machine: Boolean(bloodBank.has_apheresis_machine),
        apheresis_slots_free: bloodBank.apheresis_slots_free ?? 0,
        apheresis_kits_available: bloodBank.apheresis_kits_available ?? 0,
        apheresis_donor_radius_km: bloodBank.apheresis_donor_radius_km ?? DEFAULT_DONOR_RADIUS_KM,
        sdp_charge_inr: bloodBank.sdp_charge_inr ?? null,
        sdp_charge_cap_inr: MAX_SDP_CHARGE_INR
      }
    });

  } catch (error) {
    console.error("Error fetching inventory:", error);
    return NextResponse.json({ error: 'Failed to fetch inventory' }, { status: 500 });
  }
}

// PUT - Update inventory item
export async function PUT(req) {
  try {
    await connectDB();
    
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = token.userId || token.sub;
    const data = await req.json();
    
    // Find blood bank profile for this user
    const bloodBank = await BloodBank.findOne({ user_id: userId });
    if (!bloodBank) {
      return NextResponse.json({ error: 'Blood bank profile not found' }, { status: 404 });
    }

    const { itemId, units_available, expiry_date } = data;
    if (!itemId) {
      return NextResponse.json({ error: 'Item ID is required' }, { status: 400 });
    }

    // Validate units is a non-negative number
    if (units_available !== undefined && units_available < 0) {
      return NextResponse.json({ error: "Units available must be a non-negative number" }, { status: 400 });
    }

    // Validate expiry date is in the future
    if (expiry_date) {
      const expiryDateObj = new Date(expiry_date);
      if (isNaN(expiryDateObj) || expiryDateObj <= new Date()) {
        return NextResponse.json({ error: "Expiry date must be a valid future date" }, { status: 400 });
      }
    }

    // Update inventory item (only if it belongs to this blood bank)
    const updateData = {};
    if (units_available !== undefined) updateData.units_available = parseInt(units_available);
    if (expiry_date) updateData.expiry_date = new Date(expiry_date);

    const updatedItem = await BloodInventory.findOneAndUpdate(
      { _id: itemId, bloodbank_id: bloodBank._id },
      updateData,
      { new: true }
    );

    if (!updatedItem) {
      return NextResponse.json({ error: 'Inventory item not found' }, { status: 404 });
    }

    let deleted = false;
    if (updatedItem.units_available <= 0) {
      await BloodInventory.deleteOne({ _id: updatedItem._id });
      deleted = true;
    }

    afterStockWrite(bloodBank._id, updatedItem.blood_type);

    return NextResponse.json({
      success: true,
      deleted,
      message: deleted ? 'Inventory item reached 0 and was removed' : 'Inventory item updated successfully',
      item: deleted ? null : updatedItem
    });

  } catch (error) {
    console.error("Error updating inventory item:", error);
    return NextResponse.json({ error: 'Failed to update inventory item' }, { status: 500 });
  }
}

// DELETE - Remove inventory item
export async function DELETE(req) {
  try {
    await connectDB();
    
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = token.userId || token.sub;
    const { searchParams } = new URL(req.url);
    const itemId = searchParams.get('itemId');
    
    if (!itemId) {
      return NextResponse.json({ error: 'Item ID is required' }, { status: 400 });
    }

    // Find blood bank profile for this user
    const bloodBank = await BloodBank.findOne({ user_id: userId });
    if (!bloodBank) {
      return NextResponse.json({ error: 'Blood bank profile not found' }, { status: 404 });
    }

    // Delete inventory item (only if it belongs to this blood bank)
    const deletedItem = await BloodInventory.findOneAndDelete({
      _id: itemId,
      bloodbank_id: bloodBank._id
    });

    if (!deletedItem) {
      return NextResponse.json({ error: 'Inventory item not found' }, { status: 404 });
    }

    afterStockWrite(bloodBank._id, deletedItem.blood_type);

    return NextResponse.json({
      success: true,
      message: 'Inventory item deleted successfully'
    });

  } catch (error) {
    console.error("Error deleting inventory item:", error);
    return NextResponse.json({ error: 'Failed to delete inventory item' }, { status: 500 });
  }
}

// PATCH - Update apheresis readiness, kit stock, donor radius, and SDP charge (capped at Rs. 11,000)
export async function PATCH(req) {
  try {
    await connectDB();

    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = token.userId || token.sub;
    const bloodBank = await BloodBank.findOne({ user_id: userId });
    if (!bloodBank) {
      return NextResponse.json({ error: 'Blood bank profile not found' }, { status: 404 });
    }

    const data = await req.json();
    const {
      has_apheresis_machine,
      apheresis_slots_free,
      apheresis_kits_available,
      apheresis_donor_radius_km,
      sdp_charge_inr
    } = data;

    if (typeof has_apheresis_machine === 'boolean') {
      bloodBank.has_apheresis_machine = has_apheresis_machine;
    }
    if (apheresis_slots_free !== undefined) {
      const slots = Math.floor(Number(apheresis_slots_free));
      if (!Number.isFinite(slots) || slots < 0) {
        return NextResponse.json({ error: 'Free apheresis slots must be 0 or more' }, { status: 400 });
      }
      bloodBank.apheresis_slots_free = slots;
    }
    if (apheresis_kits_available !== undefined) {
      const kits = Math.floor(Number(apheresis_kits_available));
      if (!Number.isFinite(kits) || kits < 0) {
        return NextResponse.json({ error: 'Apheresis kits available must be 0 or more' }, { status: 400 });
      }
      bloodBank.apheresis_kits_available = kits;
    }
    if (apheresis_donor_radius_km !== undefined) {
      const radius = Number(apheresis_donor_radius_km);
      if (!Number.isFinite(radius) || radius < 1 || radius > 100) {
        return NextResponse.json({ error: 'Donor alert radius must be between 1 and 100 km' }, { status: 400 });
      }
      bloodBank.apheresis_donor_radius_km = radius;
    }
    if (sdp_charge_inr !== undefined) {
      const chargeCheck = validateSdpCharge(sdp_charge_inr);
      if (!chargeCheck.ok) {
        return NextResponse.json({ error: chargeCheck.error }, { status: 400 });
      }
      bloodBank.sdp_charge_inr = chargeCheck.value;
    }

    await bloodBank.save();

    return NextResponse.json({
      success: true,
      message: 'Apheresis readiness updated successfully',
      apheresis: {
        has_apheresis_machine: bloodBank.has_apheresis_machine,
        apheresis_slots_free: bloodBank.apheresis_slots_free,
        apheresis_kits_available: bloodBank.apheresis_kits_available,
        apheresis_donor_radius_km: bloodBank.apheresis_donor_radius_km,
        sdp_charge_inr: bloodBank.sdp_charge_inr,
        sdp_charge_cap_inr: MAX_SDP_CHARGE_INR
      }
    });
  } catch (error) {
    console.error("Error updating apheresis readiness:", error);
    return NextResponse.json({ error: 'Failed to update apheresis readiness' }, { status: 500 });
  }
}