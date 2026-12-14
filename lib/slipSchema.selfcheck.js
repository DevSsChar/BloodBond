import assert from "node:assert/strict";
import { maskMobile, normalizeMobile, sameSlipData, sanitizeSlipData } from "./slipSchema.js";

// phone normalisation
assert.equal(normalizeMobile("919876543210"), "+919876543210");
assert.equal(normalizeMobile("+91 98765-43210"), "+919876543210");
assert.equal(normalizeMobile("12345"), null);
assert.equal(maskMobile("+919876543210"), "********3210");

// OCR mode: junk becomes null, never throws, unknown keys (e.g. raw_text) are dropped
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

// edit detection
const a = sanitizeSlipData(good).data;
assert.equal(sameSlipData(a, { ...a }), true);
assert.equal(sameSlipData(a, { ...a, doctor_name: "Other" }), false);

console.log("slipSchema selfcheck passed");
