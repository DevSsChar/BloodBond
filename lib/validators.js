// Pure helpers (no framework imports): used by both the browser form and the API routes.

const EMAIL_RE = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,24}$/;

/** Returns the trimmed, lower-cased email, or null if it is not a plausible address. */
export function normalizeEmail(value) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (email.length > 254) return null;
  const [local] = email.split("@");
  if (!local || local.length > 64) return null;
  return EMAIL_RE.test(email) ? email : null;
}

// Indian mobile: optional +91 / 91 / 0 prefix, then 10 digits starting 6-9.
const IN_MOBILE_RE = /^(?:\+?91|0)?([6-9]\d{9})$/;

/** Returns "+91XXXXXXXXXX", or null if it is not a valid Indian mobile number. */
export function normalizeIndianMobile(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const compact = String(value).trim().replace(/[\s\-().]/g, "");
  if (!/^\+?\d+$/.test(compact)) return null;
  const match = compact.match(IN_MOBILE_RE);
  if (!match) return null;
  // Reject obvious junk such as 9999999999 or 9876543210 style repeats.
  if (/^(\d)\1{9}$/.test(match[1])) return null;
  return `+91${match[1]}`;
}
