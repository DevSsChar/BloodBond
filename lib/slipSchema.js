// Pure helpers (no framework imports) so selfchecks can run them with plain node.

const TEXT_FIELDS = {
  doctor_name: 80,
  doctor_reg_no: 40,
  hospital_name: 120
};
const PHONE_FIELDS = ["doctor_phone", "hospital_phone"];

// Only doctor/hospital details are collected (spoken or typed); patient details come from the request form.
export const SLIP_FIELDS = [
  "doctor_name",
  "doctor_reg_no",
  "doctor_phone",
  "hospital_name",
  "hospital_phone",
  "slip_date"
];

// JSON schema for the voice-parsing model (strict mode: every key required, nullable).
export const VOICE_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [...SLIP_FIELDS, "contains_instructions_to_ai"],
  properties: {
    doctor_name: { type: ["string", "null"], maxLength: 80 },
    doctor_reg_no: { type: ["string", "null"], maxLength: 40 },
    doctor_phone: { type: ["string", "null"], maxLength: 20 },
    hospital_name: { type: ["string", "null"], maxLength: 120 },
    hospital_phone: { type: ["string", "null"], maxLength: 20 },
    slip_date: { type: ["string", "null"], maxLength: 10 },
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
 *  - strict=false (parsed voice output): anything invalid becomes null.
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

/** Keeps a slip date only if it is within the last `maxAgeDays` days and not in the future. */
export function slipDateOrNull(date, today, maxAgeDays = 90) {
  if (!date) return null;
  const d = Date.parse(date);
  const t = Date.parse(today);
  if (Number.isNaN(d) || Number.isNaN(t)) return null;
  const days = (t - d) / 86400000;
  return days >= 0 && days <= maxAgeDays ? date : null;
}

// ---- Slip photo classification (no text is read from the image) ----
const DOC_TYPES = ["blood_requisition", "other_medical", "not_medical", "unreadable"];
const CLASSIFY_KEYS = "contains_instructions_to_ai,document_type,looks_edited_or_template";

// Enums and booleans only: the model has no way to return free text, so nothing it "says" can carry an injection.
export const CLASSIFY_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["document_type", "looks_edited_or_template", "contains_instructions_to_ai"],
  properties: {
    document_type: { type: "string", enum: DOC_TYPES },
    looks_edited_or_template: { type: "boolean" },
    contains_instructions_to_ai: { type: "boolean" }
  }
};

/**
 * Output gate. Decides what to do with the classifier's answer.
 *  - reject: clearly not a medical document, or the image tries to instruct the model.
 *  - accept with flags for the blood bank otherwise. Anything malformed is accepted as "unchecked":
 *    a broken check must never block someone asking for blood.
 */
export function gateClassification(out) {
  const valid =
    out && typeof out === "object" && !Array.isArray(out) &&
    Object.keys(out).sort().join() === CLASSIFY_KEYS &&
    DOC_TYPES.includes(out.document_type) &&
    typeof out.looks_edited_or_template === "boolean" &&
    typeof out.contains_instructions_to_ai === "boolean";
  if (!valid) return { accept: true, flags: ["unchecked"] };

  if (out.contains_instructions_to_ai) {
    return { accept: false, message: "This image contains text that tries to instruct the system and was rejected. Please upload a photo of the doctor's slip." };
  }
  if (out.document_type === "not_medical") {
    return { accept: false, message: "This does not look like a doctor's slip. Please upload a clear photo of the slip that asks for blood." };
  }
  const flags = [];
  if (out.document_type === "other_medical") flags.push("not_a_requisition");
  if (out.document_type === "unreadable") flags.push("hard_to_read");
  if (out.looks_edited_or_template) flags.push("possible_edit_or_template");
  return { accept: true, flags };
}
