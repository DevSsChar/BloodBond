// Pure rules for the near-expiry exchange. No imports, so lib/exchange.selfcheck.js runs on plain node.
export const ALERT_DAYS = 7;
export const MIN_HOURS_LEFT = 24;

const HOUR = 3600000;

/** Why a lot cannot be listed, or null if it can. A lot received by transfer is never passed on. */
export function listingBlock(lot, now = new Date()) {
  if (lot.source === "transfer") return "Units received by transfer cannot be listed again";
  if (!(lot.units_available > 0)) return "This lot has no units";
  const hours = (new Date(lot.expiry_date).getTime() - now.getTime()) / HOUR;
  if (!(hours >= MIN_HOURS_LEFT)) return "Less than 24 hours left before expiry";
  if (hours > ALERT_DAYS * 24) return "Only lots expiring within 7 days can be listed";
  return null;
}

/** Earliest expiry that may still be offered or approved. */
export const minUsableExpiry = (now = new Date()) => new Date(now.getTime() + MIN_HOURS_LEFT * HOUR);

const MOVES = {
  approve: { from: ["requested"], to: "approved", by: ["sender"] },
  decline: { from: ["requested"], to: "declined", by: ["sender"] },
  cancel: { from: ["requested", "approved", "packed"], to: "cancelled", by: ["sender", "receiver"] },
  pack: { from: ["approved"], to: "packed", by: ["sender"] },
  pickup: { from: ["packed"], to: "in_transit", by: ["sender"] },
  receive: { from: ["in_transit"], to: "received", by: ["receiver"] },
  refuse: { from: ["in_transit"], to: "refused", by: ["receiver"] }
};

/** New status for an action, or null if this side may not do it from this status. */
export function nextStatus(action, status, side) {
  if (!Object.hasOwn(MOVES, action)) return null;
  const move = MOVES[action];
  return move.from.includes(status) && move.by.includes(side) ? move.to : null;
}

/** Whole number from 1 to max, or null. */
export function parseUnits(value, max) {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= max ? n : null;
}

/** Trimmed, upper-cased, unique bag numbers, exactly `count` of them, or null. */
export function parseBagNumbers(list, count) {
  if (!Array.isArray(list) || list.length !== count) return null;
  const clean = list.map((v) => (typeof v === "string" ? v.trim().toUpperCase() : ""));
  if (clean.some((v) => !v || v.length > 40) || new Set(clean).size !== count) return null;
  return clean;
}

/** Whole blood is matched on the same ABO group and Rh only. */
export const isSameGroup = (a, b) => Boolean(a) && a === b;

/** True when the daily check should tell the owning bank about this lot. */
export const needsAlert = (lot, now = new Date()) => !lot.expiry_alerted_at && listingBlock(lot, now) === null;

export const isExpired = (date, now = new Date()) => new Date(date).getTime() <= now.getTime();
