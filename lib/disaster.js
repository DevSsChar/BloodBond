// Pure rules for Disaster Command Dashboard (zero imports so lib/disaster.selfcheck.js runs on plain node).

export const DEFAULT_RADIUS_KM = 50;
export const URGENCY_LEVELS = ["now", "within_1h", "within_6h"];
export const DISASTER_COMPONENTS = ["whole_blood", "rbc", "ffp", "rdp", "sdp"];
export const RARE_BLOOD_TYPES = new Set(["O-", "A-", "B-", "AB-"]);

export const DEFAULT_SAFETY_STOCK = {
  "O+": 4, "A+": 4, "B+": 4, "AB+": 4,
  "O-": 2, "A-": 2, "B-": 2, "AB-": 2
};

const URGENCY_WEIGHT = { now: 100, within_1h: 60, within_6h: 25 };
const COMPONENT_WEIGHT = { rbc: 1.5, whole_blood: 1.4, ffp: 1.2, rdp: 1.1, sdp: 1.1 };

export function normalizeBloodType(value) {
  if (typeof value !== "string") return "";
  return value.trim().toUpperCase().replace(/−/g, "-");
}

export function safetyFloorFor(bloodType, bankSafetyStock = null) {
  const bt = normalizeBloodType(bloodType);
  if (bankSafetyStock) {
    const custom = typeof bankSafetyStock.get === "function"
      ? bankSafetyStock.get(bt)
      : bankSafetyStock[bt];
    if (Number.isFinite(Number(custom)) && Number(custom) >= 0) return Number(custom);
  }
  return DEFAULT_SAFETY_STOCK[bt] ?? 2;
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function computeTriageScore({ urgency = "within_1h", patientCount = 1, items = [] }) {
  const base = URGENCY_WEIGHT[urgency] ?? 25;
  const patients = Math.min(Math.max(Number(patientCount) || 1, 1), 100);
  let componentScore = 0;
  let rareBonus = 0;

  for (const item of items) {
    const units = Math.max(Number(item.units_requested) || 0, 0);
    const weight = COMPONENT_WEIGHT[item.component] ?? 1;
    componentScore += units * weight;
    if (RARE_BLOOD_TYPES.has(normalizeBloodType(item.blood_type))) {
      rareBonus = Math.max(rareBonus, normalizeBloodType(item.blood_type) === "O-" ? 30 : 15);
    }
  }

  return Math.round(base + componentScore + rareBonus + Math.min(patients * 2, 40));
}

function stockKey(bloodType, component) {
  return `${normalizeBloodType(bloodType)}|${component || "rbc"}`;
}

/**
 * Greedy nearest-surplus allocator (swap with OR-Tools min-cost flow later for multi-district events).
 * requests: [{ _id, hospital_id, hospital_name, location: { lat, lng }, priority_score, items: [{ blood_type, component, units_requested, units_allocated }] }]
 * banks: [{ _id, name, latitude, longitude, safety_stock, stock: [{ blood_type, component, units_available }] }]
 */
export function suggestAllocations({ requests = [], banks = [] }) {
  // Build mutable surplus pool per bank so a bank never dips below its safety floor.
  const pool = banks.map((b) => {
    const usable = new Map();
    for (const row of b.stock || []) {
      const bt = normalizeBloodType(row.blood_type);
      const comp = row.component || "whole_blood";
      const k = stockKey(bt, comp);
      usable.set(k, (usable.get(k) || 0) + (Number(row.units_available) || 0));
    }
    for (const [k, total] of usable.entries()) {
      const bt = k.split("|")[0];
      const floor = safetyFloorFor(bt, b.safety_stock);
      usable.set(k, Math.max(0, total - floor));
    }
    return { bank: b, usable };
  });

  const sortedRequests = [...requests].sort((a, b) => (b.priority_score || 0) - (a.priority_score || 0));
  const allocations = [];
  const unmetGaps = [];

  for (const req of sortedRequests) {
    const reqLat = req.location?.lat ?? 0;
    const reqLng = req.location?.lng ?? 0;

    const banksByDist = [...pool]
      .map((entry) => ({
        entry,
        distanceKm: Math.round(haversineKm(reqLat, reqLng, entry.bank.latitude, entry.bank.longitude) * 10) / 10
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm);

    for (const item of req.items || []) {
      const bt = normalizeBloodType(item.blood_type);
      const comp = item.component || "rbc";
      const k = stockKey(bt, comp);
      let remaining = Math.max(0, (Number(item.units_requested) || 0) - (Number(item.units_allocated) || 0));
      if (remaining === 0) continue;

      for (const { entry, distanceKm } of banksByDist) {
        if (remaining <= 0) break;
        const avail = entry.usable.get(k) || 0;
        if (avail <= 0) continue;

        const take = Math.min(avail, remaining);
        entry.usable.set(k, avail - take);
        remaining -= take;

        allocations.push({
          request_id: req._id,
          from_bank_id: entry.bank._id,
          from_bank_name: entry.bank.name,
          to_hospital_name: req.hospital_name,
          blood_type: bt,
          component: comp,
          units: take,
          distance_km: distanceKm
        });
      }

      if (remaining > 0) {
        unmetGaps.push({
          request_id: req._id,
          hospital_name: req.hospital_name,
          blood_type: bt,
          component: comp,
          units_short: remaining
        });
      }
    }
  }

  return { allocations, unmetGaps };
}

/**
 * Flags blood groups whose total usable surplus across the zone drops below threshold,
 * ranking the lowest-stock banks to anchor targeted donor call waves.
 */
export function detectCriticalShortages({ banks = [], thresholds = { "O-": 4 } }) {
  const shortages = [];
  for (const [rawType, threshold] of Object.entries(thresholds)) {
    const bt = normalizeBloodType(rawType);
    const perBank = banks.map((b) => {
      const total = (b.stock || [])
        .filter((s) => normalizeBloodType(s.blood_type) === bt)
        .reduce((sum, s) => sum + (Number(s.units_available) || 0), 0);
      const floor = safetyFloorFor(bt, b.safety_stock);
      return {
        bank_id: b._id,
        bank_name: b.name,
        total_units: total,
        usable_units: Math.max(0, total - floor)
      };
    });

    const totalUsable = perBank.reduce((sum, x) => sum + x.usable_units, 0);
    if (totalUsable < threshold) {
      shortages.push({
        blood_type: bt,
        total_usable: totalUsable,
        threshold,
        target_banks: perBank.sort((a, b) => a.total_units - b.total_units)
      });
    }
  }
  return shortages;
}

export function countWaveDonations(donorWaves = []) {
  const byGroup = {};
  for (const w of donorWaves) {
    const bt = normalizeBloodType(w.blood_type);
    const count = (w.donors || []).filter((d) => d.status === "donated").length;
    if (bt && count > 0) byGroup[bt] = (byGroup[bt] || 0) + count;
  }
  return byGroup;
}

export function buildCloseOutSummary({ event, requests = [], allocations = [], donorWaves = [] }) {
  let totalRequested = 0;
  let totalDelivered = 0;
  const gapsByKey = new Map();

  for (const req of requests) {
    for (const item of req.items || []) {
      const reqUnits = Number(item.units_requested) || 0;
      const delUnits = Number(item.units_delivered) || 0;
      totalRequested += reqUnits;
      totalDelivered += delUnits;
      const gap = Math.max(0, reqUnits - delUnits);
      if (gap > 0) {
        const k = stockKey(item.blood_type, item.component);
        gapsByKey.set(k, (gapsByKey.get(k) || 0) + gap);
      }
    }
  }

  const reqCreatedAt = new Map(requests.map((r) => [String(r._id), new Date(r.createdAt || event?.triggered_at || Date.now()).getTime()]));
  const deliveryMins = [];
  const transferIds = [];

  for (const alloc of allocations) {
    if (alloc.transfer_id) transferIds.push(String(alloc.transfer_id));
    if (alloc.status === "delivered" && alloc.delivered_at) {
      const start = reqCreatedAt.get(String(alloc.request_id));
      const end = new Date(alloc.delivered_at).getTime();
      if (start && end >= start) deliveryMins.push((end - start) / 60000);
    }
  }

  const avgDeliveryMinutes = deliveryMins.length
    ? Math.round(deliveryMins.reduce((a, b) => a + b, 0) / deliveryMins.length)
    : null;

  const waveByGroup = countWaveDonations(donorWaves);
  const waveTotal = Object.values(waveByGroup).reduce((sum, n) => sum + n, 0);

  return {
    event_id: event?._id ? String(event._id) : null,
    title: event?.title || "Disaster Event",
    total_requested: totalRequested,
    total_moved: totalDelivered,
    wave_donations: waveTotal,
    wave_donations_by_group: waveByGroup,
    fulfillment_pct: totalRequested ? Math.round((totalDelivered / totalRequested) * 100) : 0,
    avg_request_to_delivery_min: avgDeliveryMinutes,
    unmet_gaps: [...gapsByKey.entries()].map(([k, units]) => {
      const [blood_type, component] = k.split("|");
      return { blood_type, component, units };
    }),
    linked_transfer_ids: [...new Set(transferIds)],
    generated_at: new Date().toISOString()
  };
}
