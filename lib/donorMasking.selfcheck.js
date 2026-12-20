import assert from "node:assert/strict";
import {
  viewerSeesDonorDetails,
  maskRequest,
  trackingView,
  emergencyCheckView,
  maskContactRequest,
  checkRelayText
} from "./donorMasking.js";

const when = new Date("2026-12-01T10:00:00Z");

const full = () => ({
  _id: "r1",
  blood_type: "O+",
  units_required: 2,
  request_type: "emergency",
  status: "accepted",
  requested_date: when,
  fulfilled_date: when,
  rejection_reason: null,
  replacement_assignment_status: "assigned",
  replacement_donor_id: {
    _id: "d1",
    blood_type: "B-",
    mobile_number: "9876543210",
    user_id: { name: "Asha Patel", email: "asha@donor.test", mobile_number: "9876543210" }
  },
  replacement_contact_request_id: "c1",
  replacement_message: "Emergency replenishment request from City Bank.",
  requested_by_user: { name: "Ravi Requester", email: "ravi@family.test", mobile_number: "9000000001" },
  requested_by_hospital: null,
  emergency_contact_name: "Attendant Name",
  emergency_contact_mobile: "9000000002",
  emergency_details: "cardiac surgery tonight",
  hospital_location: "Ward 4",
  user_latitude: 23.0225,
  user_longitude: 72.5714,
  emergency_requester_name: "Ravi Requester",
  emergency_requester_email: "ravi@family.test",
  emergency_requester_phone: "9000000003",
  relation_to_patient: "brother-in-law",
  slip_data: { patient: "secret" },
  extra_future_field: "must not leak",
  bloodbank_id: {
    _id: "b1",
    name: "City Blood Bank",
    address: "Ashram Road",
    contact_number: "07912345678",
    email: "bank@city.test",
    user_id: "u9",
    location: { coordinates: [72.5, 23.0] }
  }
});

// ---- who sees donor details
assert.equal(viewerSeesDonorDetails("bloodbank_admin"), true);
for (const role of ["user", "hospital", undefined, null, "", "admin", "BLOODBANK_ADMIN"]) {
  assert.equal(viewerSeesDonorDetails(role), false, `role ${role} must not see donor details`);
}

// ---- maskRequest: bank sees everything, unchanged
assert.deepEqual(maskRequest(full(), "bloodbank_admin"), full());

// ---- maskRequest: everyone else
for (const role of ["user", "hospital", null, undefined, "something-else"]) {
  const src = full();
  const m = maskRequest(src, role);
  const json = JSON.stringify(m);
  for (const secret of ["Asha Patel", "asha@donor.test", "9876543210", "d1"]) {
    assert.ok(!json.includes(secret), `${secret} leaked for role ${role}`);
  }
  assert.ok(!("replacement_donor_id" in m), "donor id removed");
  assert.ok(!("replacement_contact_request_id" in m), "contact request id removed");
  assert.deepEqual(m.replacement_donor, { confirmed: true, blood_type: "B-" });
  // the requester's own details are the caller's own data and stay
  assert.equal(m.requested_by_user.name, "Ravi Requester");
  assert.equal(m.status, "accepted");
  // the input is not changed
  assert.ok(src.replacement_donor_id, "input must not be mutated");
}

// no donor assigned
{
  const src = full();
  src.replacement_donor_id = null;
  const m = maskRequest(src, "user");
  assert.equal(m.replacement_donor, null);
  assert.ok(!("replacement_donor_id" in m));
}
// donor only as an id (not populated)
{
  const src = full();
  src.replacement_donor_id = "d1";
  const m = maskRequest(src, "hospital");
  assert.deepEqual(m.replacement_donor, { confirmed: true, blood_type: null });
  assert.ok(!JSON.stringify(m).includes("d1"));
}
// a mongoose document has toObject()
{
  const plain = full();
  const doc = { toObject: () => plain };
  const m = maskRequest(doc, "user");
  assert.ok(!JSON.stringify(m).includes("asha@donor.test"));
}

// ---- trackingView: an allow-list
{
  const v = trackingView(full());
  assert.deepEqual(Object.keys(v).sort(), [
    "_id", "blood_type", "bloodbank_id", "charge_inr", "component", "fulfilled_date", "issued_at",
    "needed_by", "rejection_reason", "replacement_assignment_status", "replacement_donor",
    "request_type", "requested_date", "status", "transport_note", "units_required"
  ].sort());
  assert.deepEqual(v.bloodbank_id, {
    name: "City Blood Bank", address: "Ashram Road", contact_number: "07912345678", email: "bank@city.test"
  });
  assert.deepEqual(v.replacement_donor, { confirmed: true, blood_type: "B-" });
  const json = JSON.stringify(v);
  for (const secret of [
    "Asha Patel", "asha@donor.test", "9876543210", "Ravi", "ravi@family.test", "9000000001", "9000000002",
    "9000000003", "Attendant", "cardiac", "Ward 4", "23.0225", "72.5714", "brother-in-law", "secret", "must not leak", "u9"
  ]) {
    assert.ok(!json.includes(secret), `${secret} leaked in the tracking view`);
  }
  assert.equal(trackingView({ ...full(), bloodbank_id: null }).bloodbank_id, null);
  assert.equal(trackingView({ ...full(), replacement_donor_id: null }).replacement_donor, null);
  assert.equal(trackingView({ toObject: () => full() }).status, "accepted");
}

// ---- the navbar check
assert.deepEqual(emergencyCheckView(full()), { _id: "r1", request_type: "emergency" });

// ---- contact requests
{
  const cr = () => ({
    _id: "c1", bloodType: "O+", urgencyLevel: "High", status: "pending", message: "hello",
    requesterId: { _id: "u1", name: "Bank", email: "b@x.test" },
    donorId: { _id: "d1", name: "Asha Patel", email: "asha@donor.test", mobile_number: "9876543210", blood_type: "B-" }
  });
  assert.deepEqual(maskContactRequest(cr(), "bloodbank_admin"), cr());
  for (const role of ["user", "hospital", null]) {
    const m = maskContactRequest(cr(), role);
    const json = JSON.stringify(m);
    for (const secret of ["Asha Patel", "asha@donor.test", "9876543210"]) assert.ok(!json.includes(secret));
    assert.deepEqual(m.donorId, { _id: "d1", blood_type: "B-" });
    assert.equal(m.status, "pending");
  }
  const idOnly = { ...cr(), donorId: "d1" };
  assert.deepEqual(maskContactRequest(idOnly, "user").donorId, { _id: "d1", blood_type: null });
}

// ---- relay text
{
  const ok = (t) => assert.equal(checkRelayText(t).ok, true, `should accept: ${t}`);
  const bad = (t) => assert.equal(checkRelayText(t).ok, false, `should refuse: ${t}`);
  ok("Thank you, we will be at the bank by 5 pm.");
  ok("Please confirm 2 units for the patient in ward 4");
  ok("123456 is a six digit number");           // 6 digits is allowed
  bad("call me on 9876543210");
  bad("call me on 98765 43210");
  bad("call me on 98765-43210");
  bad("call me on (987) 654.3210");
  bad("1234567");                                // 7 digits
  bad("mail me at ravi@family.test");
  bad("see https://example.com/x");
  bad("see www.example.com");
  bad("visit example.com now");
  bad("");
  bad("   ");
  bad(undefined);
  bad(null);
  bad(12345);
  bad({ toString: () => "hello" });
  ok("a".repeat(300));
  bad("a".repeat(301));
  assert.equal(checkRelayText("  hello   there  ").text, "hello there", "trimmed and spaces collapsed");
  assert.match(checkRelayText("9876543210").error, /phone/i);
}

console.log("donor masking self-check ok");
