import mongoose from "mongoose";
import BloodInventory from "@/models/BloodInventory.js";
import BloodBankStockAttestation from "@/models/BloodBankStockAttestation.js";
import { BLOOD_TYPES } from "@/lib/stockFreshness.js";
import { clampLotDecrease } from "@/lib/lotEdits.js";

function oid(id) {
  return new mongoose.Types.ObjectId(String(id));
}

export async function aggregateUnitsByType(bloodbankId) {
  const rows = await BloodInventory.aggregate([
    { $match: { bloodbank_id: oid(bloodbankId) } },
    { $group: { _id: "$blood_type", units: { $sum: "$units_available" } } }
  ]);
  const map = Object.fromEntries(BLOOD_TYPES.map((t) => [t, 0]));
  for (const row of rows) {
    if (row._id in map) map[row._id] = row.units;
  }
  return map;
}

export async function getAttestationsForBank(bloodbankId) {
  const docs = await BloodBankStockAttestation.find({ bloodbank_id: oid(bloodbankId) });
  const byType = Object.fromEntries(BLOOD_TYPES.map((t) => [t, null]));
  for (const doc of docs) byType[doc.blood_type] = doc;
  return byType;
}

export async function getAttestationsForBanks(bloodbankIds, bloodType) {
  if (!bloodbankIds.length) return [];
  const query = { bloodbank_id: { $in: bloodbankIds.map(oid) } };
  if (bloodType) query.blood_type = bloodType;
  return BloodBankStockAttestation.find(query);
}

export async function syncUnitsReportedFromInventory(bloodbankId) {
  const units = await aggregateUnitsByType(bloodbankId);
  await Promise.all(
    BLOOD_TYPES.map((blood_type) =>
      BloodBankStockAttestation.findOneAndUpdate(
        { bloodbank_id: oid(bloodbankId), blood_type },
        { $set: { units_reported: units[blood_type] } },
        { upsert: true, new: true }
      )
    )
  );
}

export async function confirmAllTypesUnchanged(bloodbankId, verificationStartedAt) {
  const units = await aggregateUnitsByType(bloodbankId);
  await Promise.all(
    BLOOD_TYPES.map((blood_type) =>
      BloodBankStockAttestation.findOneAndUpdate(
        { bloodbank_id: oid(bloodbankId), blood_type },
        {
          units_reported: units[blood_type],
          last_verified_at: verificationStartedAt,
          last_verified_via: "telegram"
        },
        { upsert: true }
      )
    )
  );
}

export async function getLotsForType(bloodbankId, bloodType) {
  return BloodInventory.find({
    bloodbank_id: oid(bloodbankId),
    blood_type: bloodType,
    units_available: { $gt: 0 }
  }).sort({ expiry_date: 1 });
}

async function stampType(bloodbankId, bloodType, verificationStartedAt) {
  const units = await aggregateUnitsByType(bloodbankId);
  await BloodBankStockAttestation.findOneAndUpdate(
    { bloodbank_id: oid(bloodbankId), blood_type: bloodType },
    {
      units_reported: units[bloodType] ?? 0,
      last_verified_at: verificationStartedAt,
      last_verified_via: "telegram"
    },
    { upsert: true }
  );
  return units[bloodType] ?? 0;
}

export async function applyLotDecreases(bloodbankId, bloodType, draftById, verificationStartedAt) {
  const lots = await getLotsForType(bloodbankId, bloodType);
  for (const lot of lots) {
    const next = clampLotDecrease(lot.units_available, draftById?.[String(lot._id)]);
    if (next === 0) await lot.deleteOne();
    else if (next !== lot.units_available) {
      lot.units_available = next;
      await lot.save();
    }
  }
  return stampType(bloodbankId, bloodType, verificationStartedAt);
}

export async function addReceivedLot(bloodbankId, bloodType, units, expiryDate, verificationStartedAt) {
  const n = Math.max(0, Math.floor(Number(units)));
  if (n < 1 || !expiryDate) return stampType(bloodbankId, bloodType, verificationStartedAt);
  await BloodInventory.create({
    bloodbank_id: oid(bloodbankId),
    blood_type: bloodType,
    units_available: n,
    expiry_date: expiryDate
  });
  return stampType(bloodbankId, bloodType, verificationStartedAt);
}
