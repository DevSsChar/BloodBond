import assert from "assert/strict";
import {
  buildCloseOutSummary,
  computeTriageScore,
  countWaveDonations,
  detectCriticalShortages,
  haversineKm,
  suggestAllocations
} from "./disaster.js";

// Kochi bus accident example (40 injured, 50 km radius)
const banks = [
  {
    _id: "b1", name: "Ernakulam General", latitude: 9.9816, longitude: 76.2999,
    stock: [
      { blood_type: "O+", component: "rbc", units_available: 9 }, // 5 usable (floor 4)
      { blood_type: "O-", component: "rbc", units_available: 3 }, // 1 usable (floor 2)
      { blood_type: "O+", component: "ffp", units_available: 6 }  // 2 usable (floor 4)
    ]
  },
  {
    _id: "b2", name: "Aluva Regional", latitude: 10.1076, longitude: 76.3516,
    stock: [
      { blood_type: "O+", component: "rbc", units_available: 10 }, // 6 usable
      { blood_type: "O-", component: "rbc", units_available: 4 },  // 2 usable
      { blood_type: "O+", component: "ffp", units_available: 8 }   // 4 usable
    ]
  },
  {
    _id: "b3", name: "Kottayam Medical", latitude: 9.5916, longitude: 76.5222,
    stock: [
      { blood_type: "O+", component: "rbc", units_available: 14 }, // 10 usable
      { blood_type: "O-", component: "rbc", units_available: 2 }   // 0 usable (at floor)
    ]
  }
];

const reqA = {
  _id: "rA",
  hospital_name: "Hospital A",
  location: { lat: 9.99, lng: 76.30 },
  urgency: "within_1h",
  patient_count: 12,
  createdAt: "2026-12-20T10:00:00.000Z",
  items: [
    { blood_type: "O+", component: "rbc", units_requested: 8, units_allocated: 0, units_delivered: 8 },
    { blood_type: "O-", component: "rbc", units_requested: 4, units_allocated: 0, units_delivered: 3 },
    { blood_type: "O+", component: "ffp", units_requested: 6, units_allocated: 0, units_delivered: 6 }
  ]
};
reqA.priority_score = computeTriageScore({ urgency: reqA.urgency, patientCount: reqA.patient_count, items: reqA.items });

const reqB = {
  _id: "rB",
  hospital_name: "Hospital B",
  location: { lat: 10.10, lng: 76.35 },
  urgency: "within_6h",
  patient_count: 4,
  items: [{ blood_type: "O+", component: "rbc", units_requested: 4, units_allocated: 0 }]
};
reqB.priority_score = computeTriageScore({ urgency: reqB.urgency, patientCount: reqB.patient_count, items: reqB.items });

assert.ok(reqA.priority_score > reqB.priority_score, "Urgent rare-group batch must outrank routine batch");
assert.ok(haversineKm(9.9816, 76.2999, 10.1076, 76.3516) < 20, "Ernakulam to Aluva should be < 20 km");

const { allocations, unmetGaps } = suggestAllocations({ requests: [reqB, reqA], banks });

// Nearest-first allocation for 8 O+ RBC: 5 from Ernakulam + 3 from Aluva
const aOpos = allocations.filter((a) => a.request_id === "rA" && a.blood_type === "O+" && a.component === "rbc");
assert.equal(aOpos.length, 2);
assert.equal(aOpos[0].from_bank_id, "b1");
assert.equal(aOpos[0].units, 5);
assert.equal(aOpos[1].from_bank_id, "b2");
assert.equal(aOpos[1].units, 3);

// Safety floor respected: 4 O- requested -> 1 (b1) + 2 (b2) = 3 allocated, 1 unmet gap
assert.equal(unmetGaps.length, 1);
assert.equal(unmetGaps[0].blood_type, "O-");
assert.equal(unmetGaps[0].units_short, 1);

// Critical O- shortage flagged, lowest bank ranked first
const shortages = detectCriticalShortages({ banks, thresholds: { "O-": 4 } });
assert.equal(shortages.length, 1);
assert.equal(shortages[0].total_usable, 3);
assert.equal(shortages[0].target_banks[0].bank_id, "b3");

// Wave donation counting + close-out summary
const sampleWaves = [{ blood_type: "B+", donors: [{ status: "notified" }, { status: "donated" }] }];
assert.deepEqual(countWaveDonations(sampleWaves), { "B+": 1 });

// Close-out summary math
const report = buildCloseOutSummary({
  event: { _id: "ev1", title: "Bus accident near Kochi" },
  requests: [reqA],
  allocations: [{ request_id: "rA", status: "delivered", delivered_at: "2026-12-20T10:34:00.000Z", transfer_id: "tr1" }],
  donorWaves: sampleWaves
});
assert.equal(report.total_moved, 17);
assert.equal(report.wave_donations, 1);
assert.equal(report.avg_request_to_delivery_min, 34);
assert.deepEqual(report.unmet_gaps, [{ blood_type: "O-", component: "rbc", units: 1 }]);
assert.deepEqual(report.linked_transfer_ids, ["tr1"]);

console.log("disaster.selfcheck.js: all checks passed");
