import connectDB from "@/db/connectDB.mjs";
import BloodBank from "@/models/BloodBank.js";
import BloodInventory from "@/models/BloodInventory.js";
import DisasterEvent from "@/models/DisasterEvent.js";
import DisasterRequest from "@/models/DisasterRequest.js";
import DisasterAllocation from "@/models/DisasterAllocation.js";
import DisasterDonorWave from "@/models/DisasterDonorWave.js";
import {
  DEFAULT_RADIUS_KM,
  countWaveDonations,
  detectCriticalShortages,
  haversineKm,
  normalizeBloodType,
  safetyFloorFor
} from "@/lib/disaster.js";

export async function getEventSnapshot(eventId) {
  await connectDB();
  const event = await DisasterEvent.findById(eventId).lean();
  if (!event) return null;

  const radius = event.radius_km || DEFAULT_RADIUS_KM;
  const allBanks = await BloodBank.find({}, "name address latitude longitude contact_number safety_stock").lean();
  const nearbyBanks = allBanks
    .map((b) => ({
      ...b,
      distance_km: Math.round(haversineKm(event.center.lat, event.center.lng, b.latitude, b.longitude) * 10) / 10
    }))
    .filter((b) => b.distance_km <= radius)
    .sort((a, b) => a.distance_km - b.distance_km);

  const bankIds = nearbyBanks.map((b) => b._id);
  const now = new Date();
  const invRows = bankIds.length
    ? await BloodInventory.find({
        bloodbank_id: { $in: bankIds },
        units_available: { $gt: 0 },
        expiry_date: { $gt: now }
      }).lean()
    : [];

  const stockByBank = new Map();
  for (const row of invRows) {
    const key = String(row.bloodbank_id);
    if (!stockByBank.has(key)) stockByBank.set(key, []);
    stockByBank.get(key).push({
      blood_type: normalizeBloodType(row.blood_type),
      component: row.component || "whole_blood",
      units_available: row.units_available
    });
  }

  const banks = nearbyBanks.map((b) => {
    const stock = stockByBank.get(String(b._id)) || [];
    const usableByGroup = {};
    for (const s of stock) {
      usableByGroup[s.blood_type] = (usableByGroup[s.blood_type] || 0) + s.units_available;
    }
    const summary = Object.entries(usableByGroup).map(([blood_type, total]) => {
      const floor = safetyFloorFor(blood_type, b.safety_stock);
      return { blood_type, total, floor, usable: Math.max(0, total - floor) };
    });
    return { ...b, stock, summary };
  });

  const [requests, allocations, donorWaves] = await Promise.all([
    DisasterRequest.find({ event_id: event._id }).sort({ priority_score: -1, createdAt: 1 }).lean(),
    DisasterAllocation.find({ event_id: event._id }).sort({ createdAt: 1 }).lean(),
    DisasterDonorWave.find({ event_id: event._id }).sort({ createdAt: -1 }).lean()
  ]);

  const shortages = detectCriticalShortages({ banks, thresholds: { "O-": 4 } });
  const waveDonationsByGroup = countWaveDonations(donorWaves);
  const waveDonationsTotal = Object.values(waveDonationsByGroup).reduce((sum, n) => sum + n, 0);

  return {
    event,
    banks,
    requests,
    allocations,
    donorWaves,
    shortages,
    waveDonationsByGroup,
    waveDonationsTotal
  };
}
