import assert from "node:assert/strict";
import { gateClassification, maskMobile, normalizeMobile, sanitizeSlipData, slipDateOrNull } from "./slipSchema.js";

// phone normalisation
assert.equal(normalizeMobile("919876543210"), "+919876543210");
assert.equal(normalizeMobile("+91 98765-43210"), "+919876543210");
assert.equal(normalizeMobile("12345"), null);
assert.equal(maskMobile("+919876543210"), "********3210");

// Lenient mode: junk becomes null, never throws, unknown keys are dropped
const ocr = sanitizeSlipData({ doctor_name: "  Dr\u0000 S  ", doctor_phone: "call me", slip_date: "yesterday", raw_text: "x", patient_name: "nope" });
assert.equal(ocr.data.doctor_name, "Dr S");
assert.equal(ocr.data.doctor_phone, null);
assert.equal(ocr.data.slip_date, null);
assert.ok(!("raw_text" in ocr.data) && !("patient_name" in ocr.data));

// strict mode: doctor name + one phone required, invalid values reported
const good = { doctor_name: "Satyendra", hospital_phone: "0141-2334845", hospital_name: "Test Hospital" };
assert.equal(sanitizeSlipData(good, { strict: true }).ok, true);
assert.equal(sanitizeSlipData({ ...good, hospital_phone: null }, { strict: true }).ok, false);
assert.equal(sanitizeSlipData({ ...good, doctor_name: null }, { strict: true }).ok, false);
assert.equal(sanitizeSlipData({ ...good, doctor_phone: "abc" }, { strict: true }).ok, false);
assert.equal(sanitizeSlipData({ ...good, hospital_name: "x".repeat(200) }, { strict: true }).ok, false);
assert.equal(sanitizeSlipData({ ...good, doctor_name: "<script>alert(1)</script>" }, { strict: true }).data.doctor_name.includes("<"), false);

// A hallucinated old date or a future date is dropped; a recent one is kept.
assert.equal(slipDateOrNull("2023-10-05", "2025-03-05"), null);
assert.equal(slipDateOrNull("2025-03-06", "2025-03-05"), null);
assert.equal(slipDateOrNull("2025-03-05", "2025-03-05"), "2025-03-05");
assert.equal(slipDateOrNull("2025-02-20", "2025-03-05"), "2025-02-20");
assert.equal(slipDateOrNull(null, "2025-03-05"), null);

// Slip classification gate
const ok = { document_type: "blood_requisition", looks_edited_or_template: false, contains_instructions_to_ai: false };
assert.deepEqual(gateClassification(ok), { accept: true, flags: [] });
assert.equal(gateClassification({ ...ok, document_type: "not_medical" }).accept, false);
assert.equal(gateClassification({ ...ok, contains_instructions_to_ai: true }).accept, false);
assert.deepEqual(gateClassification({ ...ok, looks_edited_or_template: true }), { accept: true, flags: ["possible_edit_or_template"] });
assert.deepEqual(gateClassification({ ...ok, document_type: "other_medical" }), { accept: true, flags: ["not_a_requisition"] });
assert.deepEqual(gateClassification({ ...ok, document_type: "unreadable" }), { accept: true, flags: ["hard_to_read"] });
// Malformed or padded output (extra key, bad enum, wrong type, not an object) never blocks, it is just flagged
for (const bad of [{ ...ok, extra: "x" }, { ...ok, document_type: "genuine" }, { ...ok, looks_edited_or_template: "no" }, null, "text", []]) {
  assert.deepEqual(gateClassification(bad), { accept: true, flags: ["unchecked"] });
}

console.log("slipSchema selfcheck passed");
