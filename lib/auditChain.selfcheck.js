import assert from "node:assert/strict";
import { GENESIS_HASH, canonical, buildEntry, hashEntry, verifyChain } from "./auditChain.js";

const t0 = new Date("2026-12-19T10:00:00.000Z");
const at = (m) => new Date(t0.getTime() + m * 60000);

const input = (over = {}) => ({
  action: "donor_details_viewed",
  actor_user_id: "u1",
  actor_role: "bloodbank_admin",
  actor_name: "Alpha Bank",
  subject_donor_ids: ["d1", "d2"],
  ...over
});

// canonical form ignores key order and undefined, and writes dates as ISO text
assert.equal(canonical({ b: 1, a: [2, { d: 1, c: undefined }] }), canonical({ a: [2, { c: undefined, d: 1 }], b: 1 }));
assert.equal(canonical({ d: at(0) }), `{"d":"2026-12-19T10:00:00.000Z"}`);
assert.equal(canonical({ id: { toHexString: () => "abc" } }), `{"id":"abc"}`);

// first entry sits on the genesis hash and starts at 1
const e1 = buildEntry(null, input({ action: "consent_granted", purpose: "personal_data", notice_version: "v1", subject_donor_ids: ["d1"], actor_role: "user" }), at(0));
assert.equal(e1.seq, 1);
assert.equal(e1.prev_hash, GENESIS_HASH);
assert.match(e1.hash, /^[0-9a-f]{64}$/);
assert.equal(e1.hash, hashEntry(e1));

// each entry links to the one before
const e2 = buildEntry(e1, input(), at(1));
const e3 = buildEntry(e2, input({ action: "donor_contacted", subject_donor_ids: ["d2"] }), at(2));
assert.equal(e2.seq, 2);
assert.equal(e2.prev_hash, e1.hash);
assert.equal(e3.prev_hash, e2.hash);

// an intact chain verifies, and an empty log is fine
assert.deepEqual(verifyChain([e1, e2, e3]), { ok: true, count: 3 });
assert.deepEqual(verifyChain([]), { ok: true, count: 0 });

// order of the array does not matter, seq does
assert.equal(verifyChain([e3, e1, e2]).ok, true);

// changing any hashed field is caught at that entry
const edited = (e, over) => ({ ...e, ...over });
for (const [field, value] of [
  ["actor_name", "Someone Else"],
  ["actor_user_id", "u9"],
  ["action", "consent_withdrawn"],
  ["subject_donor_ids", ["d1"]],
  ["created_at", at(99)],
  ["meta", { count: 1 }]
]) {
  const r = verifyChain([e1, edited(e2, { [field]: value }), e3]);
  assert.equal(r.ok, false, `${field} edit must break the chain`);
  assert.equal(r.at, 2);
  assert.equal(r.reason, "hash_mismatch");
}

// rewriting an entry AND its hash still breaks the link to the next entry
const forged = buildEntry(e1, input({ actor_name: "Forged" }), at(1));
const r2 = verifyChain([e1, forged, e3]);
assert.equal(r2.ok, false);
assert.equal(r2.at, 3);
assert.equal(r2.reason, "prev_hash_mismatch");

// a removed entry shows as a gap in seq, and a removed first entry as a bad start
assert.deepEqual(verifyChain([e1, e3]), { ok: false, at: 3, reason: "seq_gap" });
assert.deepEqual(verifyChain([e2, e3]), { ok: false, at: 2, reason: "seq_gap" });

// duplicate seq is caught
assert.equal(verifyChain([e1, e2, e2]).ok, false);

console.log("audit chain self-check ok");
