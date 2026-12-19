import connectDB from "@/db/connectDB.mjs";
import Donor from "@/models/Doner.js";
import EligibilityCheck from "@/models/EligibilityCheck.js";
import { evaluate, validateInput } from "@/lib/eligibilityRules.js";
import { computeNextEligibleAt, getCooldownStatus } from "@/lib/donorEligibility.js";

const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : undefined);

/** What the server knows about the donor, in the shape the rules expect (before validation). */
export function profileFromDonor(donor, weightOverride) {
  const profile = {
    weight: typeof weightOverride === "number" ? weightOverride : donor.weight,
    gender: donor.gender || null,
    firstTime: !donor.total_donations && !donor.last_donation_date,
    lastDonationDate: day(donor.last_donation_date) || null
  };
  if (donor.date_of_birth) profile.dob = day(donor.date_of_birth);
  else profile.age = donor.age;
  return profile;
}

/**
 * Runs the rules for a signed-in donor and saves the outcome.
 * The profile always comes from the database. Only the answers (and the current weight) come from the request,
 * and the result is computed here, never taken from the browser. The answers are not stored.
 */
export async function checkAndSave({ user, donor, answers, weight, now = new Date() }) {
  const parsed = validateInput({ profile: profileFromDonor(donor, weight), answers }, now);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const evaluation = evaluate(parsed.value, now);
  await applyResult({ user, donor, evaluation, now });
  return { ok: true, evaluation };
}

/**
 * Applies a result to the donor. Recomputed from scratch each time, so a re-check can also correct an earlier deferral:
 * next_eligible_at is the later of the post-donation date and the deferral date, and never anything else.
 */
export async function applyResult({ user, donor, evaluation, now = new Date() }) {
  await connectDB();
  const baseline = donor.last_donation_date ? computeNextEligibleAt(donor.last_donation_date, donor.gender) : null;
  const deferral = evaluation.result === "deferred" ? evaluation.eligibleFrom : null;
  const dates = [baseline, deferral].filter(Boolean);
  const next = dates.length ? new Date(Math.max(...dates.map((d) => d.getTime()))) : null;
  const permanent = evaluation.result === "permanent";

  const set = { next_eligible_at: next, permanently_deferred: permanent };
  if (permanent) set.is_critical_ready = false;
  await Donor.updateOne({ _id: donor._id }, { $set: set });

  await EligibilityCheck.findOneAndUpdate(
    { donor_id: donor._id },
    {
      $set: {
        user_id: user._id,
        result: evaluation.result,
        category: evaluation.category,
        eligible_from: deferral,
        checked_at: now,
        reminder_sent_at: null
      }
    },
    { upsert: true }
  );
}

/** What the donor's dashboard shows: the saved result plus the live cooldown. */
export async function statusForDonor(donor) {
  await connectDB();
  const check = await EligibilityCheck.findOne({ donor_id: donor._id }).lean();
  const cooldown = getCooldownStatus(donor);
  return {
    check: check
      ? { result: check.result, category: check.category, eligible_from: check.eligible_from, checked_at: check.checked_at }
      : null,
    cooldown: { in_cooldown: cooldown.inCooldown, permanent: Boolean(cooldown.permanent), eligible_at: cooldown.nextEligibleAt }
  };
}
