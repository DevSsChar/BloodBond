import assert from "node:assert/strict";
import {
  listingBlock, nextStatus, parseUnits, parseBagNumbers, isSameGroup, needsAlert, isExpired
} from "./exchange.js";

const now = new Date("2026-06-01T00:00:00Z");
const inHours = (h) => new Date(now.getTime() + h * 3600000);
const lot = (over = {}) => ({ units_available: 4, expiry_date: inHours(72), source: "own", ...over });

// expiry window and one hop
assert.equal(listingBlock(lot(), now), null);
assert.equal(listingBlock(lot({ expiry_date: inHours(24) }), now), null);
assert.equal(listingBlock(lot({ expiry_date: inHours(168) }), now), null);
assert.match(listingBlock(lot({ expiry_date: inHours(23) }), now), /24 hours/);
assert.match(listingBlock(lot({ expiry_date: inHours(169) }), now), /7 days/);
assert.match(listingBlock(lot({ source: "transfer" }), now), /transfer/i);
assert.match(listingBlock(lot({ units_available: 0 }), now), /no units/i);
assert.equal(listingBlock(lot({ source: undefined }), now), null); // lots saved before this feature

// status moves: action, current status, caller's side
assert.equal(nextStatus("approve", "requested", "sender"), "approved");
assert.equal(nextStatus("approve", "requested", "receiver"), null);
assert.equal(nextStatus("approve", "approved", "sender"), null); // double tap
assert.equal(nextStatus("decline", "requested", "sender"), "declined");
assert.equal(nextStatus("pack", "approved", "sender"), "packed");
assert.equal(nextStatus("pickup", "packed", "sender"), "in_transit");
assert.equal(nextStatus("receive", "in_transit", "receiver"), "received");
assert.equal(nextStatus("receive", "in_transit", "sender"), null);
assert.equal(nextStatus("refuse", "in_transit", "receiver"), "refused");
for (const s of ["requested", "approved", "packed"]) {
  assert.equal(nextStatus("cancel", s, "sender"), "cancelled");
  assert.equal(nextStatus("cancel", s, "receiver"), "cancelled");
}
assert.equal(nextStatus("cancel", "in_transit", "sender"), null);
assert.equal(nextStatus("cancel", "packed", "stranger"), null);
assert.equal(nextStatus("toString", "requested", "sender"), null);

// input checks
assert.equal(parseUnits(3, 4), 3);
assert.equal(parseUnits("4", 4), 4);
for (const bad of [0, 5, 1.5, -1, "x", null, undefined, true, [2]]) assert.equal(parseUnits(bad, 4), null);
assert.deepEqual(parseBagNumbers([" a1 ", "B2"], 2), ["A1", "B2"]);
assert.equal(parseBagNumbers(["A1", "a1"], 2), null); // duplicate
assert.equal(parseBagNumbers(["A1"], 2), null);
assert.equal(parseBagNumbers(["A1", " "], 2), null);
assert.equal(parseBagNumbers([{}, "B"], 2), null);
assert.equal(parseBagNumbers("A1,B2", 2), null);

// matching
assert.equal(isSameGroup("O+", "O+"), true);
assert.equal(isSameGroup("O-", "O+"), false);
assert.equal(isSameGroup(undefined, undefined), false);

console.log("exchange self-check ok");

// daily alert
assert.equal(needsAlert(lot(), now), true);
assert.equal(needsAlert(lot({ expiry_alerted_at: now }), now), false);
assert.equal(needsAlert(lot({ source: "transfer" }), now), false);
assert.equal(needsAlert(lot({ units_available: 0 }), now), false);
assert.equal(needsAlert(lot({ expiry_date: inHours(23) }), now), false);
assert.equal(needsAlert(lot({ expiry_date: inHours(200) }), now), false);
assert.equal(isExpired(inHours(1), now), false);
assert.equal(isExpired(inHours(0), now), true);
assert.equal(isExpired(inHours(-1), now), true);

console.log("exchange expiry checks ok");
