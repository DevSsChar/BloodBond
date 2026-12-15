import assert from "node:assert/strict";
import { normalizeIndianMobile } from "./validators.js";

for (const ok of ["9876543210", "+91 98765 43210", "09876543210", "91-9876543210", "(+91) 98765-43210"]) {
  assert.equal(normalizeIndianMobile(ok), "+919876543210", ok);
}
for (const bad of ["", "12345", "5876543210", "98765432", "98765432101", "+1 9876543210", "abcdefghij", "9999999999", "98765-4321x", "+919876543210123", null]) {
  assert.equal(normalizeIndianMobile(bad), null, String(bad));
}

// Telegram reports numbers as bare digits; they must compare equal to what was typed on the form.
assert.equal(normalizeIndianMobile("919876543210"), normalizeIndianMobile("+91 98765 43210"));
assert.notEqual(normalizeIndianMobile("919876543211"), normalizeIndianMobile("9876543210"));

console.log("validators selfcheck passed");
