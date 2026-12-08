export function clampLotDecrease(original, draft) {
  const n = Math.floor(Number(draft));
  if (!Number.isFinite(n)) return original;
  return Math.max(0, Math.min(original, n));
}

export function parseExpiryDate(text, now = new Date()) {
  const m = String(text).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (d < today) return null;
  const max = new Date(today);
  max.setUTCDate(max.getUTCDate() + 365);
  if (d > max) return null;
  return d;
}

export function formatLotDay(date) {
  return new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export function assertLotEdits() {
  if (clampLotDecrease(5, 3) !== 3) throw new Error("decrease allowed");
  if (clampLotDecrease(5, 9) !== 5) throw new Error("increase on a lot is not allowed");
  if (clampLotDecrease(5, -1) !== 0) throw new Error("floor at 0");
  const now = new Date("2026-01-10T12:00:00Z");
  if (!parseExpiryDate("2026-01-10", now)) throw new Error("today ok");
  if (parseExpiryDate("2026-01-09", now)) throw new Error("past rejected");
  if (parseExpiryDate("2026-13-01", now)) throw new Error("invalid month");
  if (!parseExpiryDate("2026-02-01", now)) throw new Error("future ok");
}
