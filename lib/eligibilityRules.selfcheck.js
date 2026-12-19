import assert from "node:assert/strict";
import { evaluate, validateInput, PERIODS } from "./eligibilityRules.js";

const now = new Date("2026-06-01T00:00:00.000Z");
const d = (s) => new Date(`${s}T00:00:00.000Z`);
const iso = (x) => (x ? x.toISOString().slice(0, 10) : null);

const profile = (over = {}) => ({ age: 30, weight: 70, gender: "male", firstTime: false, lastDonationDate: null, ...over });
const answers = (over = {}) => ({ permanentCondition: false, eaten: true, ...over });
const run = (p = {}, a = {}) => evaluate({ profile: profile(p), answers: answers(a) }, now);

// clean donor
let r = run();
assert.equal(r.result, "eligible");
assert.equal(r.eligibleFrom, null);
assert.deepEqual(r.notes, []);

// permanent condition
r = run({}, { permanentCondition: true });
assert.deepEqual([r.result, r.category], ["permanent", "permanent_condition"]);

// age rules
assert.equal(run({ age: 65 }).result, "eligible");
assert.deepEqual([run({ age: 66 }).result, run({ age: 66 }).category], ["permanent", "age"]);
assert.equal(run({ age: 61, firstTime: false }).result, "eligible");
assert.deepEqual([run({ age: 61, firstTime: true }).result, run({ age: 61, firstTime: true }).category], ["permanent", "age"]);
assert.equal(run({ age: 60, firstTime: true }).result, "eligible");
assert.equal(run({ age: 18 }).result, "eligible");
// under 18 with a date of birth: deferred to the 18th birthday
r = run({ age: undefined, dob: d("2009-06-15") });
assert.deepEqual([r.result, r.category, iso(r.eligibleFrom)], ["deferred", "age", "2027-06-15"]);
// the day of the 18th birthday is fine
assert.equal(run({ age: undefined, dob: d("2008-06-01") }).result, "eligible");
// under 18 with only an age: about (18 - age) years away
r = run({ age: 17 });
assert.deepEqual([r.result, r.category, iso(r.eligibleFrom)], ["deferred", "age", "2027-06-01"]);

// weight
r = run({ weight: 44.9 });
assert.deepEqual([r.result, r.category, iso(r.eligibleFrom)], ["deferred", "weight", "2026-09-01"]);
assert.equal(run({ weight: 45 }).result, "eligible");

// haemoglobin
r = run({}, { haemoglobin: 12.4 });
assert.deepEqual([r.result, r.category, iso(r.eligibleFrom)], ["deferred", "haemoglobin", "2026-09-01"]);
assert.equal(run({}, { haemoglobin: 12.5 }).result, "eligible");
assert.equal(run({}, { haemoglobin: null }).result, "eligible");

// gap since the last donation: 90 days men, 120 women and others
r = run({ lastDonationDate: d("2026-04-01") });
assert.deepEqual([r.result, r.category, iso(r.eligibleFrom)], ["deferred", "last_donation", "2026-06-30"]);
assert.equal(run({ lastDonationDate: d("2026-03-01") }).result, "eligible");
r = run({ gender: "female", lastDonationDate: d("2026-03-01") });
assert.deepEqual([r.result, iso(r.eligibleFrom)], ["deferred", "2026-06-29"]);
assert.equal(run({ gender: "other", lastDonationDate: d("2026-03-01") }).result, "deferred");
assert.equal(run({ gender: null, lastDonationDate: d("2026-03-01") }).result, "deferred");

// time-based deferrals
r = run({}, { tattoo: d("2026-03-01") });
assert.deepEqual([r.category, iso(r.eligibleFrom)], ["tattoo", "2026-09-01"]);
assert.equal(run({}, { tattoo: d("2025-11-01") }).result, "eligible");
r = run({}, { tattoo: d("2026-03-31") });
assert.equal(iso(r.eligibleFrom), "2026-09-30", "month end clamps (31 March + 6 months)");
r = run({}, { illness: d("2026-05-25") });
assert.deepEqual([r.category, iso(r.eligibleFrom)], ["illness", "2026-06-08"]);
r = run({}, { medicine: d("2026-05-30") });
assert.deepEqual([r.category, iso(r.eligibleFrom)], ["medicine", "2026-06-06"]);
r = run({}, { surgery: { type: "major", date: d("2026-01-10") } });
assert.deepEqual([r.category, iso(r.eligibleFrom)], ["surgery", "2027-01-10"]);
r = run({}, { surgery: { type: "minor", date: d("2026-01-10") } });
assert.equal(iso(r.eligibleFrom), "2026-07-10");
r = run({}, { alcohol: d("2026-06-01") });
assert.deepEqual([r.category, iso(r.eligibleFrom)], ["alcohol", "2026-06-02"]);
assert.equal(run({}, { alcohol: d("2026-05-31") }).result, "eligible");

// pregnancy is only asked of women and others
r = run({ gender: "female" }, { pregnancy: { state: "pregnant" } });
assert.deepEqual([r.result, r.category], ["deferred", "pregnancy"]);
assert.equal(iso(r.eligibleFrom), "2028-03-01", "21 months from today, then re-check");
r = run({ gender: "female" }, { pregnancy: { state: "delivered", date: d("2026-02-01") } });
assert.equal(iso(r.eligibleFrom), "2027-02-01");
r = run({ gender: "female" }, { pregnancy: { state: "miscarriage", date: d("2026-02-01") } });
assert.equal(iso(r.eligibleFrom), "2026-08-01");
assert.equal(run({ gender: "male" }, { pregnancy: { state: "pregnant" } }).result, "eligible");
assert.equal(run({ gender: "female" }, { pregnancy: { state: "none" } }).result, "eligible");

// the latest end date wins, every reason is listed
r = run({}, { tattoo: d("2026-03-01"), alcohol: d("2026-06-01") });
assert.deepEqual([r.result, r.category, iso(r.eligibleFrom)], ["deferred", "tattoo", "2026-09-01"]);
assert.equal(r.reasons.length, 2);

// permanent beats any deferral
r = run({ weight: 40 }, { permanentCondition: true, tattoo: d("2026-03-01") });
assert.equal(r.result, "permanent");

// not eaten is a note, not a deferral
r = run({}, { eaten: false });
assert.deepEqual([r.result, r.notes], ["eligible", ["eat_first"]]);
r = run({}, { eaten: false, alcohol: d("2026-06-01") });
assert.deepEqual([r.result, r.notes], ["deferred", ["eat_first"]]);

// the periods table is the single place the numbers live
assert.equal(PERIODS.tattoo.months, 6);
assert.ok(PERIODS.tattoo.verify, "every period is flagged for checking against the NBTC table");

// input validation (used by the browser and again by the server)
const ok = (raw) => validateInput(raw, now);
const base = () => ({ profile: { age: 30, weight: 70, gender: "male", firstTime: false }, answers: { permanentCondition: false, eaten: true } });
assert.equal(ok(base()).ok, true);
assert.equal(ok(null).ok, false);
assert.equal(ok({ ...base(), extra: 1 }).ok, false, "unknown top-level key");
let bad = base(); bad.answers.surprise = true; assert.equal(ok(bad).ok, false, "unknown answer key");
bad = base(); bad.profile.weight = 10; assert.equal(ok(bad).ok, false);
bad = base(); bad.profile.weight = "70"; assert.equal(ok(bad).ok, false);
bad = base(); bad.profile.gender = "x"; assert.equal(ok(bad).ok, false);
bad = base(); bad.profile.age = 4; assert.equal(ok(bad).ok, false);
bad = base(); delete bad.profile.age; assert.equal(ok(bad).ok, false, "age or dob needed");
bad = base(); delete bad.profile.age; bad.profile.dob = "2000-02-30"; assert.equal(ok(bad).ok, false, "impossible date");
bad = base(); bad.answers.permanentCondition = "no"; assert.equal(ok(bad).ok, false);
bad = base(); delete bad.answers.eaten; assert.equal(ok(bad).ok, false);
bad = base(); bad.answers.tattoo = "2026-06-02"; assert.equal(ok(bad).ok, false, "future date");
bad = base(); bad.answers.tattoo = "yesterday"; assert.equal(ok(bad).ok, false);
bad = base(); bad.answers.tattoo = "2026-06-01"; assert.equal(ok(bad).ok, true, "today is fine");
bad = base(); bad.answers.haemoglobin = 2; assert.equal(ok(bad).ok, false);
bad = base(); bad.answers.haemoglobin = 13; assert.equal(ok(bad).ok, true);
bad = base(); bad.answers.surgery = { type: "huge", date: "2026-01-01" }; assert.equal(ok(bad).ok, false);
bad = base(); bad.answers.pregnancy = { state: "delivered" }; assert.equal(ok(bad).ok, false, "delivery needs a date");
bad = base(); bad.profile.lastDonationDate = "2026-07-01"; assert.equal(ok(bad).ok, false);
// validation hands back real Dates that evaluate accepts
const v = ok({ profile: { dob: "1990-01-01", weight: 60, gender: "female", firstTime: true, lastDonationDate: "2026-03-01" }, answers: { permanentCondition: false, eaten: true, tattoo: "2026-03-01" } });
assert.equal(v.ok, true);
assert.equal(evaluate(v.value, now).result, "deferred");

console.log("eligibility rules self-check ok");
