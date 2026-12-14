import assert from "node:assert/strict";
import { normalizeEmail, normalizeIndianMobile } from "./validators.js";

for (const ok of ["a@b.co", "First.Last+tag@Sub.Example.com", "x_y-z@mail.example.in"]) {
  assert.ok(normalizeEmail(ok), ok);
}
for (const bad of ["", "abc", "a@b", "a@b.", "@b.com", "a b@c.com", "a..b@c.com", ".a@c.com", "a@-b.com", "a@b..com", "a@b.c", "a@@b.com", "a@b.com,c@d.com", `${"x".repeat(65)}@b.com`, null, 5]) {
  assert.equal(normalizeEmail(bad), null, String(bad));
}
assert.equal(normalizeEmail("  Dev@Mail.COM "), "dev@mail.com");

for (const ok of ["9876543210", "+91 98765 43210", "09876543210", "91-9876543210", "(+91) 98765-43210"]) {
  assert.equal(normalizeIndianMobile(ok), "+919876543210", ok);
}
for (const bad of ["", "12345", "5876543210", "98765432", "98765432101", "+1 9876543210", "abcdefghij", "9999999999", "98765-4321x", "+919876543210123", null]) {
  assert.equal(normalizeIndianMobile(bad), null, String(bad));
}

console.log("validators selfcheck passed");
