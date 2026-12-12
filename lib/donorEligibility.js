export const THANK_YOU_DELAY_MS = 10 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function normalizeGender(gender) {
  if (!gender || typeof gender !== "string") return null;
  const g = gender.trim().toLowerCase();
  if (g === "male" || g === "female" || g === "other") return g;
  return null;
}

export function eligibilityGapDays(gender) {
  const g = normalizeGender(gender);
  if (g === "male") return 90;
  if (g === "female") return 120;
  return 120;
}

export function computeThankYouSendAt(donatedAt) {
  const ts = new Date(donatedAt).getTime();
  return new Date(ts + THANK_YOU_DELAY_MS);
}

export function computeNextEligibleAt(donatedAt, gender) {
  const ts = new Date(donatedAt).getTime();
  const days = eligibilityGapDays(gender);
  return new Date(ts + days * DAY_MS);
}

export function formatAuditDateTime(date, timeZone = "Asia/Kolkata") {
  if (!date) return "N/A";
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "N/A";
  const formatted = d.toLocaleString("en-IN", {
    timeZone,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true
  });
  return `${formatted} IST`;
}

/**
 * Cooldown status for a donor profile at a given moment.
 * Uses donor.next_eligible_at when present; otherwise falls back to
 * last_donation_date + gender gap (covers donors recorded before next_eligible_at existed).
 */
export function getCooldownStatus(donor, at = new Date()) {
  const now = new Date(at);
  let nextEligibleAt = null;

  if (donor?.next_eligible_at) {
    nextEligibleAt = new Date(donor.next_eligible_at);
  } else if (donor?.last_donation_date) {
    nextEligibleAt = computeNextEligibleAt(donor.last_donation_date, donor.gender);
  }

  if (!nextEligibleAt || Number.isNaN(nextEligibleAt.getTime())) {
    return { inCooldown: false, nextEligibleAt: null, daysRemaining: 0 };
  }

  const inCooldown = nextEligibleAt.getTime() > now.getTime();
  return {
    inCooldown,
    nextEligibleAt,
    daysRemaining: inCooldown ? Math.ceil((nextEligibleAt.getTime() - now.getTime()) / DAY_MS) : 0
  };
}

export function cooldownMessage(status, subject = "This donor", verb = "is") {
  return `${subject} ${verb} in the post-donation recovery period and ${verb === "are" ? "will be" : "is"} eligible again on ${formatAuditDateTime(status.nextEligibleAt)} (${status.daysRemaining} day(s) remaining).`;
}

export function cooldownError(status, subject) {
  const err = new Error(cooldownMessage(status, subject));
  err.statusCode = 409;
  err.code = "DONOR_IN_COOLDOWN";
  err.nextEligibleAt = status.nextEligibleAt;
  return err;
}

export function assertDonorEligibility() {
  if (eligibilityGapDays("male") !== 90) throw new Error("male gap must be 90");
  if (eligibilityGapDays("female") !== 120) throw new Error("female gap must be 120");
  if (eligibilityGapDays("other") !== 120) throw new Error("other gap must be 120");
  if (eligibilityGapDays(null) !== 120) throw new Error("unset gender gap must be 120");

  const base = new Date("2026-12-12T10:00:00.000Z");
  const thankYou = computeThankYouSendAt(base);
  if (thankYou.getTime() !== base.getTime() + 10 * 60 * 1000) {
    throw new Error("thank you delay must be exactly 10 minutes");
  }

  const nextMale = computeNextEligibleAt(base, "male");
  if (nextMale.getTime() !== base.getTime() + 90 * DAY_MS) {
    throw new Error("male next eligible must be +90 days");
  }

  const nextFemale = computeNextEligibleAt(base, "female");
  if (nextFemale.getTime() !== base.getTime() + 120 * DAY_MS) {
    throw new Error("female next eligible must be +120 days");
  }

  const donated = new Date("2026-12-12T10:00:00.000Z");
  const justAfter = new Date(donated.getTime() + 60 * 1000);
  const m = getCooldownStatus({ gender: "male", last_donation_date: donated }, justAfter);
  if (!m.inCooldown || m.daysRemaining !== 90) throw new Error("male legacy donor must be in cooldown (fallback)");
  const f89 = new Date(donated.getTime() + 100 * DAY_MS);
  if (getCooldownStatus({ gender: "male", last_donation_date: donated }, f89).inCooldown) throw new Error("male should be free after 100d");
  if (!getCooldownStatus({ gender: "female", last_donation_date: donated }, f89).inCooldown) throw new Error("female still in cooldown at 100d");
  if (!getCooldownStatus({ gender: null, last_donation_date: donated }, f89).inCooldown) throw new Error("unset gender uses 120d");
  const exact = computeNextEligibleAt(donated, "male");
  if (getCooldownStatus({ next_eligible_at: exact }, exact).inCooldown) throw new Error("eligible exactly at next_eligible_at");
  if (getCooldownStatus({ gender: "male" }, justAfter).inCooldown) throw new Error("never-donated donor must not be in cooldown");
}
