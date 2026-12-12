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
}
