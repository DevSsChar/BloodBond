export const BLOOD_TYPES = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

const FRESH_MS = 4 * 60 * 60 * 1000;
const STALE_MS = 12 * 60 * 60 * 1000;

export function hoursSince(date, now = new Date()) {
  if (!date) return Infinity;
  return (now.getTime() - new Date(date).getTime()) / 3600000;
}

export function freshnessTier(lastVerifiedAt, now = new Date()) {
  if (!lastVerifiedAt) return "stale";
  const age = now.getTime() - new Date(lastVerifiedAt).getTime();
  if (age < FRESH_MS) return "fresh";
  if (age < STALE_MS) return "ageing";
  return "stale";
}

export function freshnessScore(lastVerifiedAt, now = new Date()) {
  const h = hoursSince(lastVerifiedAt, now);
  if (!Number.isFinite(h)) return 0;
  return Math.max(0, 12 - h);
}

export function freshnessLabel(tier) {
  if (tier === "fresh") return "Updated recently";
  if (tier === "ageing") return "Confirm if possible";
  return "Call to confirm";
}

export function formatAge(lastVerifiedAt, now = new Date()) {
  const h = hoursSince(lastVerifiedAt, now);
  if (!Number.isFinite(h)) return "never verified";
  if (h < 1) return `${Math.max(1, Math.round(h * 60))}m ago`;
  if (h < 24) return `${Math.round(h)}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

export function assertStockFreshnessTiers() {
  const now = new Date("2026-01-01T12:00:00Z");
  const t = (hoursAgo) => new Date(now.getTime() - hoursAgo * 3600000);
  if (freshnessTier(t(1), now) !== "fresh") throw new Error("1h should be fresh");
  if (freshnessTier(t(4), now) !== "ageing") throw new Error("4h should be ageing");
  if (freshnessTier(t(11.9), now) !== "ageing") throw new Error("11.9h should be ageing");
  if (freshnessTier(t(12), now) !== "stale") throw new Error("12h should be stale");
  if (freshnessTier(null, now) !== "stale") throw new Error("missing date should be stale");
  if (freshnessScore(t(0), now) !== 12) throw new Error("score at 0h");
  if (freshnessScore(t(12), now) !== 0) throw new Error("score at 12h");
}

if (process.env.STOCK_FRESHNESS_SELFCHECK === "1") {
  assertStockFreshnessTiers();
}
