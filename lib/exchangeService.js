import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import BloodBank from "@/models/BloodBank.js";
import HospitalProfile from "@/models/HospitalProfile.js";
import BloodInventory from "@/models/BloodInventory.js";
import HospitalInventory from "@/models/HospitalInventory.js";
import HospitalInventoryLog from "@/models/HospitalInventoryLog.js";
import InventoryLog from "@/models/InventoryLog.js";
import ExchangeListing from "@/models/ExchangeListing.js";
import BloodTransfer from "@/models/BloodTransfer.js";
import { authenticateRole } from "@/lib/roleAuth.js";
import { getFeatureFlags } from "@/lib/featureFlags.js";
import { syncUnitsReportedFromInventory } from "@/lib/bloodbankStock.js";
import { enqueueInventoryNudge } from "@/lib/inventoryNudge.js";
import { nextStatus, parseUnits, parseBagNumbers, minUsableExpiry, isExpired } from "@/lib/exchange.js";

export class ExchangeError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const OBJECT_ID = /^[a-f\d]{24}$/i;
export function requireId(value) {
  if (typeof value !== "string" || !OBJECT_ID.test(value)) throw new ExchangeError("Not found", 404);
  return value;
}

/**
 * Wraps a route: feature flag, sign-in, the caller's bank or hospital record, and errors.
 * The handler gets an actor: { userId, role, bank, details, location }.
 */
export function exchangeRoute(handler) {
  return async (req, context) => {
    try {
      if (!getFeatureFlags().nearExpiryExchangeEnabled) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
      }
      const auth = await authenticateRole(req, ["bloodbank_admin", "hospital"]);
      if (!auth.success) return NextResponse.json({ error: auth.error }, { status: auth.status });
      await connectDB();

      const profile = auth.role === "hospital"
        ? await HospitalProfile.findOne({ user_id: auth.userId })
        : await BloodBank.findOne({ user_id: auth.userId });
      if (!profile) throw new ExchangeError("Complete your registration profile first", 403);

      const actor = {
        userId: auth.userId,
        role: auth.role,
        bank: auth.role === "bloodbank_admin" ? profile : null,
        details: { name: profile.name, address: profile.address, contact_number: profile.contact_number },
        location: { latitude: profile.latitude, longitude: profile.longitude }
      };
      return NextResponse.json(await handler(req, actor, context));
    } catch (error) {
      if (error instanceof ExchangeError) {
        return NextResponse.json({ error: error.message }, { status: error.status });
      }
      console.error("exchange route error:", error);
      return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
    }
  };
}

export function sideOf(transfer, actor) {
  if (actor.bank && String(transfer.from_bank_id) === String(actor.bank._id)) return "sender";
  if (String(transfer.to_user_id) === String(actor.userId)) return "receiver";
  return null;
}

/** Keeps the bank's attestations, audit log and Telegram nudge in step with a stock change. */
async function afterBankStockChange(bankId, userId, bloodType, delta) {
  try {
    await InventoryLog.create({
      admin_id: userId,
      bloodbank_id: bankId,
      action: delta < 0 ? "remove" : "add",
      blood_type: bloodType,
      units_changed: delta
    });
    await syncUnitsReportedFromInventory(bankId);
    enqueueInventoryNudge({ bloodbankId: bankId, reason: "inventory_event", contextBloodType: bloodType })
      .catch((err) => console.error("exchange nudge", err.message));
  } catch (err) {
    console.error("exchange stock follow-up", err.message); // the stock change itself already happened
  }
}

/** Moves a transfer only if it is still in the status the caller saw, so a double tap does nothing. */
async function claim(transfer, to, actor, set = {}, note) {
  const updated = await BloodTransfer.findOneAndUpdate(
    { _id: transfer._id, status: transfer.status },
    { $set: { ...set, status: to }, $push: { history: { status: to, by: actor.userId, note } } },
    { new: true }
  );
  if (!updated) throw new ExchangeError("This transfer has already moved on. Reload the page.", 409);
  return updated;
}

async function unclaim(transfer, previous) {
  await BloodTransfer.updateOne(
    { _id: transfer._id, status: "approved", held: false },
    { $set: { status: previous, units_approved: null, bag_numbers: [] }, $pop: { history: 1 } }
  );
}

async function approve(transfer, actor, body) {
  const units = parseUnits(body.units_approved, transfer.units_requested);
  if (!units) throw new ExchangeError(`Units must be from 1 to ${transfer.units_requested}`);
  const bags = parseBagNumbers(body.bag_numbers, units);
  if (!bags) throw new ExchangeError(`Enter ${units} different bag number(s)`);

  const updated = await claim(transfer, "approved", actor, {
    units_approved: units,
    bag_numbers: bags,
    interstate: body.interstate === true,
    from_details: actor.details
  });

  const listing = await ExchangeListing.findOneAndUpdate(
    { _id: transfer.listing_id, status: "open", units_remaining: { $gte: units } },
    { $inc: { units_remaining: -units } },
    { new: true }
  );
  if (!listing) {
    await unclaim(updated, "requested");
    throw new ExchangeError("The listing is withdrawn or has too few units left", 409);
  }

  const held = await BloodInventory.updateOne(
    {
      _id: transfer.lot_id,
      bloodbank_id: actor.bank._id,
      units_available: { $gte: units },
      expiry_date: { $gte: minUsableExpiry() }
    },
    { $inc: { units_available: -units } }
  );
  if (!held.modifiedCount) {
    await ExchangeListing.updateOne({ _id: listing._id }, { $inc: { units_remaining: units } });
    await unclaim(updated, "requested");
    throw new ExchangeError("The lot no longer has enough units, or has under 24 hours left", 409);
  }
  if (listing.units_remaining === 0) {
    await ExchangeListing.updateOne({ _id: listing._id, units_remaining: 0 }, { status: "closed" });
  }

  const result = await BloodTransfer.findByIdAndUpdate(transfer._id, { held: true }, { new: true });
  await afterBankStockChange(actor.bank._id, actor.userId, transfer.blood_type, -units);
  if (result.status !== "cancelled") return result;
  // The receiver cancelled while the units were being reserved: give them back.
  await releaseHold(result, actor.userId);
  return BloodTransfer.findById(transfer._id);
}

/** Puts held units back in the sender's lot. Safe to call twice. */
async function releaseHold(transfer, userId) {
  const owned = await BloodTransfer.findOneAndUpdate({ _id: transfer._id, held: true }, { held: false });
  if (!owned) return;
  const units = owned.units_approved;
  const back = await BloodInventory.updateOne({ _id: owned.lot_id }, { $inc: { units_available: units } });
  if (!back.matchedCount) {
    // The empty lot was removed in the meantime: recreate it with the same expiry date.
    await BloodInventory.create({
      bloodbank_id: owned.from_bank_id,
      blood_type: owned.blood_type,
      units_available: units,
      expiry_date: owned.expiry_date
    });
  }
  try {
    await ExchangeListing.updateOne(
      { _id: owned.listing_id, status: { $ne: "withdrawn" } },
      { $inc: { units_remaining: units }, $set: { status: "open" } }
    );
  } catch (err) {
    if (err?.code !== 11000) throw err; // the lot was listed again meanwhile
  }
  await afterBankStockChange(owned.from_bank_id, userId, owned.blood_type, units);
}

/** Adds received units to the receiver's stock, once, keeping the original expiry date. */
async function stockReceiver(transfer, actor) {
  if (transfer.stocked) return transfer;
  const units = transfer.units_received;

  if (transfer.to_role === "hospital") {
    const res = await HospitalInventory.updateOne(
      { transfer_id: transfer._id },
      {
        $setOnInsert: {
          transfer_id: transfer._id,
          source: "transfer",
          hospital_id: transfer.to_user_id,
          blood_type: transfer.blood_type,
          units_available: units,
          expiry_date: transfer.expiry_date,
          batch_number: `TR-${transfer._id}`
        }
      },
      { upsert: true }
    );
    if (res.upsertedCount) {
      await HospitalInventoryLog.create({
        hospital_id: transfer.to_user_id,
        blood_type: transfer.blood_type,
        action: "received",
        units_changed: units,
        units_before: 0,
        units_after: units,
        batch_number: `TR-${transfer._id}`,
        expiry_date: transfer.expiry_date,
        performed_by: actor.userId,
        reference_id: String(transfer._id),
        notes: `Transfer from ${transfer.from_details?.name || "a blood bank"}; bags ${transfer.bag_numbers.join(", ")}`
      });
    }
  } else {
    const res = await BloodInventory.updateOne(
      { transfer_id: transfer._id },
      {
        $setOnInsert: {
          transfer_id: transfer._id,
          source: "transfer",
          bloodbank_id: actor.bank._id,
          blood_type: transfer.blood_type,
          units_available: units,
          expiry_date: transfer.expiry_date
        }
      },
      { upsert: true }
    );
    if (res.upsertedCount) {
      await afterBankStockChange(actor.bank._id, actor.userId, transfer.blood_type, units);
    }
  }
  return BloodTransfer.findByIdAndUpdate(transfer._id, { stocked: true, held: false }, { new: true });
}

export async function createTransfer(actor, body) {
  const listing = await ExchangeListing.findOne({
    _id: requireId(body.listing_id),
    status: "open",
    expiry_date: { $gte: minUsableExpiry() }
  }).populate("bloodbank_id", "name address contact_number");
  if (!listing) throw new ExchangeError("This listing is no longer available", 409);
  if (actor.bank && String(listing.bloodbank_id._id) === String(actor.bank._id)) {
    throw new ExchangeError("You cannot request your own units");
  }
  const units = parseUnits(body.units, listing.units_remaining);
  if (!units) throw new ExchangeError(`Units must be from 1 to ${listing.units_remaining}`);
  if (await BloodTransfer.exists({ listing_id: listing._id, to_user_id: actor.userId, status: "requested" })) {
    throw new ExchangeError("You already have a pending request for this listing", 409);
  }

  const { name, address, contact_number } = listing.bloodbank_id;
  return BloodTransfer.create({
    listing_id: listing._id,
    lot_id: listing.lot_id,
    from_bank_id: listing.bloodbank_id._id,
    to_role: actor.role,
    to_user_id: actor.userId,
    from_details: { name, address, contact_number },
    to_details: actor.details,
    blood_type: listing.blood_type,
    expiry_date: listing.expiry_date,
    units_requested: units,
    history: [{ status: "requested", by: actor.userId }]
  });
}

export async function actOnTransfer(actor, id, body) {
  const transfer = await BloodTransfer.findById(requireId(id));
  const side = transfer && sideOf(transfer, actor);
  if (!side) throw new ExchangeError("Not found", 404);
  const { action } = body;
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) : undefined;

  // Finishing steps that were interrupted last time.
  if (action === "receive" && side === "receiver" && transfer.status === "received") {
    return stockReceiver(transfer, actor);
  }
  if (action === "cancel" && transfer.status === "cancelled") {
    await releaseHold(transfer, actor.userId);
    return BloodTransfer.findById(transfer._id);
  }

  // After a refusal the sender decides what happens to the units.
  if (action === "return_to_stock" || action === "discard") {
    if (side !== "sender" || transfer.status !== "refused" || transfer.resolution) {
      throw new ExchangeError("That step is not available", 409);
    }
    const resolved = await BloodTransfer.findOneAndUpdate(
      { _id: transfer._id, resolution: null },
      { resolution: action === "discard" ? "discarded" : "returned" },
      { new: true }
    );
    if (!resolved) throw new ExchangeError("Already decided. Reload the page.", 409);
    if (action === "return_to_stock") await releaseHold(resolved, actor.userId);
    return BloodTransfer.findById(transfer._id);
  }

  const to = nextStatus(action, transfer.status, side);
  if (!to) throw new ExchangeError("That step is not available", 409);

  if ((action === "pickup" || action === "receive") && isExpired(transfer.expiry_date)) {
    throw new ExchangeError(
      action === "pickup" ? "These units have expired. Cancel the transfer." : "These units have expired. Refuse the delivery.",
      409
    );
  }
  if (action === "approve") return approve(transfer, actor, body);
  if (action === "pack" && !transfer.held) throw new ExchangeError("The units are not reserved. Cancel and request again.", 409);

  if (action === "receive") {
    const units = parseUnits(body.units_received, transfer.units_approved);
    if (!units) throw new ExchangeError(`Units received must be from 1 to ${transfer.units_approved}. If none are usable, refuse the delivery.`);
    const claimed = await claim(transfer, to, actor, { units_received: units }, note);
    return stockReceiver(claimed, actor);
  }

  if (action === "refuse" && !note) throw new ExchangeError("Give a reason for refusing the delivery");
  const claimed = await claim(transfer, to, actor, {}, note);
  if (action === "cancel") await releaseHold(claimed, actor.userId);
  return BloodTransfer.findById(transfer._id);
}
