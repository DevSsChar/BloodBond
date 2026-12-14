// Pure helpers (no framework imports) so selfchecks can run them with plain node.

const TEXT_FIELDS = {
  doctor_name: 80,
  doctor_reg_no: 40,
  hospital_name: 120
};
const PHONE_FIELDS = ["doctor_phone", "hospital_phone"];

// Only doctor/hospital details come from the slip; patient details come from the request form.
export const SLIP_FIELDS = [
  "doctor_name",
  "doctor_reg_no",
  "doctor_phone",
  "hospital_name",
  "hospital_phone",
  "slip_date"
];

// JSON schema handed to the OCR model (strict mode: every key required, nullable).
export const SLIP_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  // raw_text comes first on purpose: the model transcribes everything it can see before
  // filling the fields, which is much more accurate than extracting in one step.
  // It is a scratchpad only and is dropped by sanitizeSlipData (never stored or shown).
  required: ["raw_text", ...SLIP_FIELDS, "document_type", "contains_instructions_to_ai"],
  properties: {
    raw_text: { type: "string", maxLength: 3000 },
    doctor_name: { type: ["string", "null"], maxLength: 80 },
    doctor_reg_no: { type: ["string", "null"], maxLength: 40 },
    doctor_phone: { type: ["string", "null"], maxLength: 20 },
    hospital_name: { type: ["string", "null"], maxLength: 120 },
    hospital_phone: { type: ["string", "null"], maxLength: 20 },
    slip_date: { type: ["string", "null"], maxLength: 10 },
    document_type: { type: "string", enum: ["blood_requisition", "other_medical", "not_medical", "unreadable"] },
    contains_instructions_to_ai: { type: "boolean" }
  }
};

export function cleanText(value, max) {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const s = String(value).replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim();
  if (!s) return null;
  return s.length > max ? undefined : s;
}

export function normalizeMobile(raw) {
  if (raw === null || raw === undefined) return null;
  const digits = String(raw).replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) return null;
  return `+${digits}`;
}

export function maskMobile(mobile) {
  if (!mobile) return null;
  const d = String(mobile).replace(/\D/g, "");
  return `${"*".repeat(Math.max(0, d.length - 4))}${d.slice(-4)}`;
}

function cleanPhone(value) {
  if (value === null || value === undefined || value === "") return null;
  const s = String(value);
  if (!/^[\d+\-()\s]{7,20}$/.test(s)) return undefined;
  const digits = s.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return undefined;
  return s.trim().replace(/\s+/g, " ");
}

function cleanDate(value) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  return Number.isNaN(Date.parse(value)) ? undefined : value;
}

/**
 * Validate + normalise slip data.
 *  - strict=false (OCR output): anything invalid becomes null.
 *  - strict=true  (user-confirmed data): invalid values are reported, and the
 *    fields the blood bank needs must be present.
 */
export function sanitizeSlipData(input, { strict = false } = {}) {
  const errors = [];
  const out = {};
  const src = input && typeof input === "object" ? input : {};

  const take = (key, value) => {
    if (value === undefined) {
      if (strict) errors.push(`${key} is invalid`);
      out[key] = null;
    } else {
      out[key] = value;
    }
  };

  for (const [key, max] of Object.entries(TEXT_FIELDS)) take(key, cleanText(src[key], max));
  for (const key of PHONE_FIELDS) take(key, cleanPhone(src[key]));
  take("slip_date", cleanDate(src.slip_date));

  if (strict) {
    if (!out.doctor_name) errors.push("doctor_name is required");
    if (!out.doctor_phone && !out.hospital_phone) {
      errors.push("a doctor or hospital phone number is required");
    }
  }

  return { ok: errors.length === 0, data: out, errors };
}

export function sameSlipData(a, b) {
  return SLIP_FIELDS.every((k) => (a?.[k] ?? null) === (b?.[k] ?? null));
}
