import assert from "node:assert/strict";
import {
  resolveTrackingStep,
  computeEta,
  normalizeTelHref,
  buildNotificationSignature,
  shouldNotifyTransition,
  buildTrackingProjection
} from "./requestTracking.js";

const now = new Date("2026-12-20T10:00:00.000Z");

// Step derivation from legacy fields
assert.equal(resolveTrackingStep({ status: "pending" }), 1);
assert.equal(resolveTrackingStep({ status: "pending", bb_verification_status: "call_verified" }), 2);
assert.equal(resolveTrackingStep({ status: "shortage_pending" }), 3);
assert.equal(resolveTrackingStep({ status: "pending", tracking_step: 4 }), 4);
assert.equal(resolveTrackingStep({ status: "accepted" }), 5);
assert.equal(resolveTrackingStep({ status: "rejected" }), 0);

// ETA defaults & overdue detection
const eta1 = computeEta({ status: "pending", request_type: "emergency", requested_date: now }, 1, now);
assert.equal(eta1.minutes_remaining, 15);
assert.equal(eta1.source, "estimated");

const etaPast = computeEta({ status: "pending", request_type: "emergency", requested_date: new Date("2026-12-20T09:00:00.000Z") }, 1, now);
assert.equal(etaPast.is_overdue, true);
assert.equal(etaPast.minutes_remaining, 0);

// Phone tel: normalization
assert.equal(normalizeTelHref("+91 98765-43210"), "tel:+919876543210");
assert.equal(normalizeTelHref("123"), null);

// 15-min bucket signature deduplication
const sigA = buildNotificationSignature({ step: 3, status: "pending", next_action_text: "Send sample", eta_at: "2026-12-20T10:02:00.000Z" });
const sigB = buildNotificationSignature({ step: 3, status: "pending", next_action_text: "Send sample", eta_at: "2026-12-20T10:12:00.000Z" });
const sigC = buildNotificationSignature({ step: 4, status: "pending", next_action_text: "Ready", eta_at: "2026-12-20T10:12:00.000Z" });
assert.equal(shouldNotifyTransition(sigA, sigB), false, "same 15m bucket should not re-notify");
assert.equal(shouldNotifyTransition(sigA, sigC), true, "step change should notify");

// Strict PII allow-list on masked projection
const proj = buildTrackingProjection(
  {
    _id: "req1",
    blood_type: "O+",
    units_required: 2,
    request_type: "emergency",
    status: "pending",
    tracking_step: 3,
    next_action_owner: "family",
    next_action_text: "Send the patient's sample to Lakeshore Bank by 4 pm.",
    emergency_requester_phone: "9999999999",
    emergency_contact_name: "Private Name",
    share_token_hash: "secret-hash",
    last_notified_signature: "sig",
    bloodbank_id: { name: "Lakeshore Bank", address: "MG Road", contact_number: "+91 9876543210" }
  },
  { maskPii: true, now }
);
assert.equal(proj.tracking.headline, "Step 3 of 5: Cross-match in progress");
assert.equal(proj.tracking.progress_percent, 60);
assert.equal(proj.tracking.bank_contact.tel_href, "tel:+919876543210");
assert.equal("emergency_requester_phone" in proj, false);
assert.equal("emergency_contact_name" in proj, false);
assert.equal("share_token_hash" in proj, false);
assert.equal("last_notified_signature" in proj, false);

console.log("requestTracking.selfcheck: OK");
