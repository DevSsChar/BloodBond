// Pure checks on consent input. Imports only consentNotices.js, so lib/consent.selfcheck.js runs on plain node.
import { PURPOSES, PURPOSE_IDS, isPurpose, normaliseLanguage } from "./consentNotices.js";

const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/**
 * Donor registration: `consents` maps purpose -> true/false.
 * Every required purpose must be exactly true. Unknown purposes and non-boolean values are refused.
 * Returns the purposes to record as granted.
 */
export function parseRegistrationConsents(consents) {
  if (!isPlainObject(consents)) return { ok: false, error: "Consent is required to register as a donor" };
  for (const [purpose, value] of Object.entries(consents)) {
    if (!isPurpose(purpose)) return { ok: false, error: `Unknown consent purpose: ${purpose}` };
    if (typeof value !== "boolean") return { ok: false, error: `Consent for ${purpose} must be true or false` };
  }
  for (const purpose of PURPOSE_IDS) {
    if (PURPOSES[purpose].required && consents[purpose] !== true) {
      return { ok: false, error: "You must agree to the Terms of Service and Privacy Policy to register as a donor" };
    }
  }
  return { ok: true, granted: PURPOSE_IDS.filter((p) => consents[p] === true) };
}

/** Changing one consent later from the dashboard. */
export function parseConsentChange(body) {
  if (!isPlainObject(body)) return { ok: false, error: "Invalid request" };
  if (!isPurpose(body.purpose)) return { ok: false, error: "Unknown consent purpose" };
  if (typeof body.granted !== "boolean") return { ok: false, error: "granted must be true or false" };
  return { ok: true, purpose: body.purpose, granted: body.granted, language: normaliseLanguage(body.language) };
}

/** Withdrawing the base consent is a request to delete the donor's data. */
export function isErasureRequest(purpose, granted) {
  return granted === false && Boolean(PURPOSES[purpose]?.required);
}
