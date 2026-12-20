import assert from "node:assert/strict";
import {
  MAX_SDP_CHARGE_INR,
  PLATELET_SHELF_LIFE_DAYS,
  defaultExpiryForComponent,
  haversineKm,
  isApheresisEligible,
  isPlateletComponent,
  normalizeComponent,
  rhWarningForPlatelets,
  validateSdpCharge
} from "./platelets.js";

const NOW = new Date("2026-10-15T10:00:00.000Z");
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

// Component helpers
assert.equal(normalizeComponent("SDP"), "sdp");
assert.equal(normalizeComponent("rdp"), "rdp");
assert.equal(normalizeComponent("unknown"), null);
assert.equal(isPlateletComponent("sdp"), true);
assert.equal(isPlateletComponent("rdp"), true);
assert.equal(isPlateletComponent("whole_blood"), false);

// 5-day expiry
const exp = defaultExpiryForComponent("sdp", NOW);
assert.equal(exp.getTime(), NOW.getTime() + PLATELET_SHELF_LIFE_DAYS * DAY);

// Charge cap
assert.equal(validateSdpCharge(MAX_SDP_CHARGE_INR).ok, true);
assert.equal(validateSdpCharge(11000).value, 11000);
assert.equal(validateSdpCharge(11001).ok, false);
assert.equal(validateSdpCharge(-1).ok, false);
assert.equal(validateSdpCharge(null).ok, true);

// Rh warning
assert.ok(rhWarningForPlatelets({ bloodType: "O-", patientSex: "female", patientAge: 28 }));
assert.equal(rhWarningForPlatelets({ bloodType: "B+", patientSex: "female", patientAge: 28 }), null);
assert.equal(rhWarningForPlatelets({ bloodType: "O-", patientSex: "male", patientAge: 28 }), null);
assert.equal(rhWarningForPlatelets({ bloodType: "O-", patientSex: "female", patientAge: 60 }), null);

// NBTC 2017 donor eligibility boundaries
const okDonor = { age: 25, weight: 60, permanently_deferred: false };
assert.equal(isApheresisEligible(okDonor, {}, NOW).eligible, true);
assert.equal(isApheresisEligible({ age: 17, weight: 60 }, {}, NOW).eligible, false);
assert.equal(isApheresisEligible({ age: 18, weight: 50 }, {}, NOW).eligible, true);
assert.equal(isApheresisEligible({ age: 60, weight: 50 }, {}, NOW).eligible, true);
assert.equal(isApheresisEligible({ age: 61, weight: 60 }, {}, NOW).eligible, false);
assert.equal(isApheresisEligible({ age: 25, weight: 49.9 }, {}, NOW).eligible, false);
assert.equal(isApheresisEligible({ age: 25, weight: 60, permanently_deferred: true }, {}, NOW).eligible, false);

// Haemoglobin & meds
assert.equal(isApheresisEligible(okDonor, { hemoglobin: 12.4 }, NOW).eligible, false);
assert.equal(isApheresisEligible(okDonor, { hemoglobin: 12.5 }, NOW).eligible, true);
assert.equal(isApheresisEligible(okDonor, { medsCheckPassed: false }, NOW).eligible, false);

// 48h gap
assert.equal(
  isApheresisEligible(okDonor, { lastApheresisAt: new Date(NOW.getTime() - 47 * HOUR) }, NOW).eligible,
  false
);
assert.equal(
  isApheresisEligible(okDonor, { lastApheresisAt: new Date(NOW.getTime() - 48 * HOUR) }, NOW).eligible,
  true
);

// 2/week cap
assert.equal(
  isApheresisEligible(
    okDonor,
    {
      apheresisDatesLastYear: [
        new Date(NOW.getTime() - 3 * DAY),
        new Date(NOW.getTime() - 6 * DAY)
      ]
    },
    NOW
  ).eligible,
  false
);

// 24/year cap
const twentyFour = Array.from({ length: 24 }, (_, i) => new Date(NOW.getTime() - (10 + i * 14) * DAY));
assert.equal(
  isApheresisEligible(okDonor, { apheresisDatesLastYear: twentyFour }, NOW).eligible,
  false
);

// 28d post whole blood
assert.equal(
  isApheresisEligible(okDonor, { lastWholeBloodAt: new Date(NOW.getTime() - 27 * DAY) }, NOW).eligible,
  false
);
assert.equal(
  isApheresisEligible(okDonor, { lastWholeBloodAt: new Date(NOW.getTime() - 28 * DAY) }, NOW).eligible,
  true
);

// Distance sanity check (Connaught Place to AIIMS Delhi ~6-7 km)
const d = haversineKm(28.6315, 77.2167, 28.5672, 77.21);
assert.ok(d > 6 && d < 8, `Expected ~7km, got ${d}`);

console.log("platelets.selfcheck passed");
