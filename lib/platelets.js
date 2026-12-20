// Pure rules for Platelet Surge Mode (RDP and SDP) following NBTC 2017 and the Telangana DCA Rs. 11,000 cap.
// Zero imports so lib/platelets.selfcheck.js runs on plain node.

export const COMPONENTS = ["whole_blood", "rdp", "sdp"];
export const MAX_SDP_CHARGE_INR = 11000;
export const PLATELET_SHELF_LIFE_DAYS = 5;
export const PLATELET_STORAGE_NOTE = "Store at 20–24°C with gentle agitation";
export const SDP_DONOR_GAP_HOURS = 48;
export const SDP_MAX_PER_WEEK = 2;
export const SDP_MAX_PER_YEAR = 24;
export const WHOLE_BLOOD_TO_SDP_DAYS = 28;
export const DEFAULT_STOCK_RADIUS_KM = 10;
export const DEFAULT_DONOR_RADIUS_KM = 15;
export const DEFAULT_WAVE_SIZE = 6;
export const STANDBY_HOURS = 24;
export const CALM_CLINICAL_NOTE =
  "A low count alone doesn't always need a transfusion; your doctor will decide.";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export function normalizeComponent(value) {
  if (!value || typeof value !== "string") return "whole_blood";
  const v = value.trim().toLowerCase();
  if (v === "rdp" || v === "sdp" || v === "whole_blood") return v;
  return null;
}

export function isPlateletComponent(component) {
  return component === "rdp" || component === "sdp";
}

export function componentLabel(component) {
  if (component === "sdp") return "SDP (Single Donor Platelets)";
  if (component === "rdp") return "RDP (Random Donor Platelets)";
  return "Whole Blood";
}

export function defaultExpiryForComponent(component, from = new Date()) {
  const base = new Date(from);
  if (isPlateletComponent(component)) {
    return new Date(base.getTime() + PLATELET_SHELF_LIFE_DAYS * DAY_MS);
  }
  return new Date(base.getTime() + 42 * DAY_MS);
}

/**
 * Validates private-centre SDP charge against the Rs. 11,000 regulatory cap.
 * Returns { ok: true, value } or { ok: false, error }.
 */
export function validateSdpCharge(chargeInr) {
  if (chargeInr === null || chargeInr === undefined || chargeInr === "") {
    return { ok: true, value: null };
  }
  const num = Number(chargeInr);
  if (!Number.isFinite(num) || num < 0) {
    return { ok: false, error: "SDP charge must be a non-negative number" };
  }
  if (num > MAX_SDP_CHARGE_INR) {
    return {
      ok: false,
      error: `SDP charge cannot exceed the ₹${MAX_SDP_CHARGE_INR.toLocaleString("en-IN")} cap`
    };
  }
  return { ok: true, value: Math.round(num) };
}

/**
 * Warns when an Rh-negative woman of child-bearing age is ordered Rh-positive platelets.
 */
export function rhWarningForPlatelets({ bloodType, patientSex, patientAge }) {
  if (!bloodType || typeof bloodType !== "string") return null;
  const bt = bloodType.trim().toUpperCase();
  const isRhNeg = bt.endsWith("-");
  const sex = typeof patientSex === "string" ? patientSex.trim().toLowerCase() : null;
  const age = patientAge !== null && patientAge !== undefined && patientAge !== "" ? Number(patientAge) : null;
  if (isRhNeg && sex === "female" && (age === null || (age >= 12 && age <= 50))) {
    return "Rh-negative women of child-bearing age need Rh-negative platelets or an anti-D injection.";
  }
  return null;
}

/**
 * NBTC 2017 eligibility check for Single Donor Platelet (SDP / apheresis) donation.
 * history: {
 *   lastApheresisAt?: Date | string | null,
 *   apheresisDatesLastYear?: Array<Date | string>,
 *   lastWholeBloodAt?: Date | string | null,
 *   hemoglobin?: number | null,
 *   medsCheckPassed?: boolean | null
 * }
 * Returns { eligible: boolean, reasons: string[], nextEligibleAt: Date | null }.
 */
export function isApheresisEligible(donor, history = {}, at = new Date()) {
  const now = new Date(at);
  const reasons = [];
  let nextEligibleAt = null;

  const pushNext = (candidate) => {
    if (!candidate) return;
    const d = new Date(candidate);
    if (Number.isNaN(d.getTime()) || d.getTime() <= now.getTime()) return;
    if (!nextEligibleAt || d.getTime() > nextEligibleAt.getTime()) nextEligibleAt = d;
  };

  if (!donor) {
    return { eligible: false, reasons: ["Donor profile missing"], nextEligibleAt: null };
  }
  if (donor.permanently_deferred) {
    return { eligible: false, reasons: ["Donor is permanently deferred"], nextEligibleAt: null };
  }

  const age = Number(donor.age);
  if (!Number.isFinite(age) || age < 18 || age > 60) {
    reasons.push("Age must be between 18 and 60 for apheresis");
  }

  const weight = Number(donor.weight);
  if (!Number.isFinite(weight) || weight < 50) {
    reasons.push("Weight must be at least 50 kg for apheresis");
  }

  if (history.hemoglobin !== null && history.hemoglobin !== undefined && history.hemoglobin !== "") {
    const hb = Number(history.hemoglobin);
    if (!Number.isFinite(hb) || hb < 12.5) {
      reasons.push("Haemoglobin must be at least 12.5 g/dL");
    }
  }

  if (history.medsCheckPassed === false) {
    reasons.push("Recent aspirin or interfering medication requires deferral");
  }

  const rawLastAph = history.lastApheresisAt ?? donor.last_apheresis_at ?? null;
  if (rawLastAph) {
    const lastAph = new Date(rawLastAph);
    if (!Number.isNaN(lastAph.getTime())) {
      const gapUntil = new Date(lastAph.getTime() + SDP_DONOR_GAP_HOURS * HOUR_MS);
      if (gapUntil.getTime() > now.getTime()) {
        reasons.push("At least 48 hours required since the last apheresis donation");
        pushNext(gapUntil);
      }
    }
  }

  const aphDates = Array.isArray(history.apheresisDatesLastYear)
    ? history.apheresisDatesLastYear
        .map((d) => new Date(d))
        .filter((d) => !Number.isNaN(d.getTime()) && d.getTime() <= now.getTime())
        .sort((a, b) => b.getTime() - a.getTime())
    : [];

  const weekAgo = now.getTime() - 7 * DAY_MS;
  const yearAgo = now.getTime() - 365 * DAY_MS;
  const inLastWeek = aphDates.filter((d) => d.getTime() > weekAgo);
  const inLastYear = aphDates.filter((d) => d.getTime() > yearAgo);

  if (inLastWeek.length >= SDP_MAX_PER_WEEK) {
    reasons.push("Maximum 2 apheresis donations per week reached");
    const oldestBlocking = inLastWeek[SDP_MAX_PER_WEEK - 1];
    pushNext(new Date(oldestBlocking.getTime() + 7 * DAY_MS));
  }

  if (inLastYear.length >= SDP_MAX_PER_YEAR) {
    reasons.push("Maximum 24 apheresis donations per year reached");
    const oldestBlocking = inLastYear[SDP_MAX_PER_YEAR - 1];
    pushNext(new Date(oldestBlocking.getTime() + 365 * DAY_MS));
  }

  const rawLastWb = history.lastWholeBloodAt ?? donor.last_donation_date ?? null;
  if (rawLastWb) {
    const lastWb = new Date(rawLastWb);
    if (!Number.isNaN(lastWb.getTime())) {
      const wbGapUntil = new Date(lastWb.getTime() + WHOLE_BLOOD_TO_SDP_DAYS * DAY_MS);
      if (wbGapUntil.getTime() > now.getTime()) {
        reasons.push("At least 28 days required after a whole blood donation");
        pushNext(wbGapUntil);
      }
    }
  }

  return {
    eligible: reasons.length === 0,
    reasons,
    nextEligibleAt
  };
}

/**
 * Great-circle distance in kilometres between two lat/lng coordinates.
 */
export function haversineKm(lat1, lng1, lat2, lng2) {
  const nums = [lat1, lng1, lat2, lng2].map(Number);
  if (nums.some((n) => !Number.isFinite(n))) return null;
  const [aLat, aLng, bLat, bLng] = nums;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const s =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}
