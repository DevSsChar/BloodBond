// Pure eligibility rules for whole-blood donation. Runs in the browser (for visitors, so nothing is sent
// anywhere) and again on the server (for a signed-in donor who saves the result).
// Imports only the pure date helper in donorEligibility.js, so lib/eligibilityRules.selfcheck.js runs on plain node.
//
// This only pre-screens. The blood bank's doctor makes the final decision on site.
import { computeNextEligibleAt } from "./donorEligibility.js";

/**
 * Every number in one place. DRAFT: written from the categories in the NBTC donor selection guidelines (June 2017).
 * Each entry is flagged `verify` and must be checked against the NBTC deferral table before launch.
 */
export const PERIODS = {
  tattoo: { months: 6, verify: true },          // tattoo, piercing
  illness: { days: 14, verify: true },          // fever, cold or flu, counted from recovery
  medicine: { days: 7, verify: true },          // a course of antibiotics or other medicine, counted from the last dose
  surgery_major: { months: 12, verify: true },
  surgery_minor: { months: 6, verify: true },   // also dental extraction
  alcohol: { days: 1, verify: true },
  delivery: { months: 12, verify: true },       // after delivery, also while breastfeeding
  miscarriage: { months: 6, verify: true },
  pregnant: { months: 21, verify: true },       // about 9 months to delivery plus 12; the donor re-checks afterwards
  weight: { months: 3, verify: true },          // re-check after gaining weight
  haemoglobin: { months: 3, verify: true }      // see a doctor, re-check later
};

export const LIMITS = {
  minAge: 18, maxAge: 65, maxFirstTimeAge: 60,
  minWeightKg: 45, minHaemoglobin: 12.5
};

const DAY = 86400000;
const startOfDay = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
const addDays = (d, n) => new Date(d.getTime() + n * DAY);

function addMonths(d, n) {
  const first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d.getUTCDate(), last)));
}

const after = (d, period) => (period.months ? addMonths(d, period.months) : addDays(d, period.days));

function ageOn(dob, now) {
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const beforeBirthday =
    now.getUTCMonth() < dob.getUTCMonth() ||
    (now.getUTCMonth() === dob.getUTCMonth() && now.getUTCDate() < dob.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}

/**
 * input: { profile, answers } with real Date objects (use validateInput to build it).
 * Returns { result: "eligible" | "deferred" | "permanent", category, eligibleFrom, reasons, notes }.
 */
export function evaluate(input, nowArg = new Date()) {
  const now = startOfDay(new Date(nowArg));
  const { profile, answers } = input;
  const reasons = [];

  // permanent
  if (answers.permanentCondition) return finish("permanent", "permanent_condition", null, reasons, answers);

  const age = profile.dob ? ageOn(profile.dob, now) : profile.age;
  if (age > LIMITS.maxAge || (profile.firstTime && age > LIMITS.maxFirstTimeAge)) {
    return finish("permanent", "age", null, reasons, answers);
  }

  // deferrals: each adds a reason only while its end date is still in the future
  const defer = (category, eligibleFrom) => {
    if (eligibleFrom.getTime() > now.getTime()) reasons.push({ category, eligibleFrom });
  };

  if (age < LIMITS.minAge) {
    defer("age", profile.dob ? addMonths(profile.dob, LIMITS.minAge * 12) : addMonths(now, (LIMITS.minAge - age) * 12));
  }
  if (profile.weight < LIMITS.minWeightKg) defer("weight", after(now, PERIODS.weight));
  if (typeof answers.haemoglobin === "number" && answers.haemoglobin < LIMITS.minHaemoglobin) {
    defer("haemoglobin", after(now, PERIODS.haemoglobin));
  }
  if (profile.lastDonationDate) {
    defer("last_donation", startOfDay(computeNextEligibleAt(profile.lastDonationDate, profile.gender)));
  }
  if (answers.tattoo) defer("tattoo", after(answers.tattoo, PERIODS.tattoo));
  if (answers.illness) defer("illness", after(answers.illness, PERIODS.illness));
  if (answers.medicine) defer("medicine", after(answers.medicine, PERIODS.medicine));
  if (answers.surgery) {
    defer("surgery", after(answers.surgery.date, answers.surgery.type === "major" ? PERIODS.surgery_major : PERIODS.surgery_minor));
  }
  if (answers.alcohol) defer("alcohol", after(answers.alcohol, PERIODS.alcohol));
  if (answers.pregnancy && profile.gender !== "male") {
    const p = answers.pregnancy;
    if (p.state === "pregnant") defer("pregnancy", after(now, PERIODS.pregnant));
    else if (p.state === "delivered") defer("pregnancy", after(p.date, PERIODS.delivery));
    else if (p.state === "miscarriage") defer("pregnancy", after(p.date, PERIODS.miscarriage));
  }

  if (reasons.length === 0) return finish("eligible", null, null, reasons, answers);
  const latest = reasons.reduce((a, b) => (b.eligibleFrom.getTime() > a.eligibleFrom.getTime() ? b : a));
  return finish("deferred", latest.category, latest.eligibleFrom, reasons, answers);
}

function finish(result, category, eligibleFrom, reasons, answers) {
  return {
    result,
    category,
    eligibleFrom,
    reasons,
    notes: answers.eaten === false ? ["eat_first"] : []
  };
}

// ---------- input checking ----------

const ANSWER_KEYS = ["permanentCondition", "eaten", "haemoglobin", "tattoo", "illness", "medicine", "surgery", "pregnancy", "alcohol"];
const PROFILE_KEYS = ["dob", "age", "weight", "gender", "firstTime", "lastDonationDate"];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const fail = (error) => ({ ok: false, error });
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** "YYYY-MM-DD" (or a Date) to a UTC midnight Date, or null when it is not a real date. */
function parseDay(v) {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : startOfDay(v);
  if (typeof v !== "string" || !DATE_RE.test(v)) return null;
  const d = new Date(`${v}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? null : d;
}

/**
 * Checks raw input (from a form or a request body) and returns { ok, value } with Dates, or { ok:false, error }.
 * Unknown keys are refused. Dates may not be in the future. A date more than five years back is accepted:
 * it simply has no effect, so the form can say "leave blank if long ago".
 */
export function validateInput(raw, nowArg = new Date()) {
  const today = startOfDay(new Date(nowArg));
  if (!isObject(raw)) return fail("Invalid request");
  if (Object.keys(raw).some((k) => k !== "profile" && k !== "answers")) return fail("Unexpected field");
  const { profile: p, answers: a } = raw;
  if (!isObject(p) || !isObject(a)) return fail("Invalid request");
  if (Object.keys(p).some((k) => !PROFILE_KEYS.includes(k))) return fail("Unexpected field in profile");
  if (Object.keys(a).some((k) => !ANSWER_KEYS.includes(k))) return fail("Unexpected field in answers");

  const day = (v, label) => {
    const d = parseDay(v);
    if (!d) return { error: `${label} is not a valid date` };
    if (d.getTime() > today.getTime()) return { error: `${label} cannot be in the future` };
    return { d };
  };

  const profile = {};
  if (typeof p.weight !== "number" || !(p.weight >= 20 && p.weight <= 250)) return fail("Weight must be a number between 20 and 250 kg");
  profile.weight = p.weight;
  if (p.gender === undefined || p.gender === null) profile.gender = null;
  else if (["male", "female", "other"].includes(p.gender)) profile.gender = p.gender;
  else return fail("Invalid gender");
  if (typeof p.firstTime !== "boolean") return fail("Tell us if this is your first donation");
  profile.firstTime = p.firstTime;
  if (p.dob !== undefined && p.dob !== null) {
    const r = day(p.dob, "Date of birth");
    if (r.error) return fail(r.error);
    const age = ageOn(r.d, today);
    if (age < 5 || age > 120) return fail("Date of birth is out of range");
    profile.dob = r.d;
  } else if (typeof p.age === "number" && Number.isInteger(p.age) && p.age >= 5 && p.age <= 120) {
    profile.age = p.age;
  } else {
    return fail("Enter your date of birth or your age");
  }
  if (p.lastDonationDate !== undefined && p.lastDonationDate !== null) {
    const r = day(p.lastDonationDate, "Last donation date");
    if (r.error) return fail(r.error);
    profile.lastDonationDate = r.d;
  } else {
    profile.lastDonationDate = null;
  }

  const answers = {};
  if (typeof a.permanentCondition !== "boolean") return fail("Answer the question about long-term conditions");
  if (typeof a.eaten !== "boolean") return fail("Tell us if you have eaten");
  answers.permanentCondition = a.permanentCondition;
  answers.eaten = a.eaten;
  if (a.haemoglobin !== undefined && a.haemoglobin !== null) {
    if (typeof a.haemoglobin !== "number" || !(a.haemoglobin >= 3 && a.haemoglobin <= 25)) return fail("Haemoglobin must be between 3 and 25 g/dL");
    answers.haemoglobin = a.haemoglobin;
  }
  for (const [key, label] of [["tattoo", "Tattoo or piercing date"], ["illness", "Recovery date"], ["medicine", "Last dose date"], ["alcohol", "Alcohol date"]]) {
    if (a[key] === undefined || a[key] === null) continue;
    const r = day(a[key], label);
    if (r.error) return fail(r.error);
    answers[key] = r.d;
  }
  if (a.surgery !== undefined && a.surgery !== null) {
    if (!isObject(a.surgery) || !["major", "minor"].includes(a.surgery.type)) return fail("Choose major or minor surgery");
    const r = day(a.surgery.date, "Surgery date");
    if (r.error) return fail(r.error);
    answers.surgery = { type: a.surgery.type, date: r.d };
  }
  if (a.pregnancy !== undefined && a.pregnancy !== null) {
    if (!isObject(a.pregnancy) || !["none", "pregnant", "delivered", "miscarriage"].includes(a.pregnancy.state)) return fail("Invalid pregnancy answer");
    const s = a.pregnancy.state;
    if (s === "delivered" || s === "miscarriage") {
      const r = day(a.pregnancy.date, "Date");
      if (r.error) return fail(r.error);
      answers.pregnancy = { state: s, date: r.d };
    } else {
      answers.pregnancy = { state: s };
    }
  }
  return { ok: true, value: { profile, answers } };
}
