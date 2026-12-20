// Pure rules for what a viewer may see about a donor, and for the short messages a requester may send one.
// No imports, so lib/donorMasking.selfcheck.js runs on plain node.
//
// Banks own the donor pool and keep the full view. Everyone else (a family member, a hospital, a signed-out
// visitor, any other role) sees only that a donor has confirmed and the donor's blood type.

const BANK_ROLE = "bloodbank_admin";

export function viewerSeesDonorDetails(role) {
  return role === BANK_ROLE;
}

/** A mongoose document becomes a plain object; a plain object is copied, never changed. */
function plain(value) {
  if (value && typeof value.toObject === "function") return { ...value.toObject() };
  return { ...value };
}

const idOf = (v) => (v && typeof v === "object" && "_id" in v ? v._id : v);

/** What a viewer without donor access learns about an assigned donor: that one confirmed, and their blood type. */
function maskedDonor(donorRef) {
  if (!donorRef) return null;
  const bloodType = typeof donorRef === "object" && donorRef.blood_type ? donorRef.blood_type : null;
  return { confirmed: true, blood_type: bloodType };
}

/**
 * A blood request as the viewer may see it. Banks get it unchanged. Everyone else gets the assigned donor
 * replaced by { confirmed, blood_type }. The requester's own details stay: they are the caller's own data.
 */
export function maskRequest(request, role) {
  if (viewerSeesDonorDetails(role)) return request;
  const out = plain(request);
  out.replacement_donor = maskedDonor(out.replacement_donor_id);
  delete out.replacement_donor_id;
  delete out.replacement_contact_request_id;
  return out;
}

/**
 * The public tracking view: an allow-list, so a field added to the request later is hidden until someone
 * chooses to show it. No requester, attendant, emergency, location or slip data.
 */
export function trackingView(request) {
  const r = plain(request);
  const bank = r.bloodbank_id && typeof r.bloodbank_id === "object" ? r.bloodbank_id : null;
  return {
    _id: r._id,
    blood_type: r.blood_type,
    component: r.component || "whole_blood",
    needed_by: r.needed_by || null,
    charge_inr: r.charge_inr ?? null,
    transport_note: r.transport_note || null,
    issued_at: r.issued_at || null,
    units_required: r.units_required,
    request_type: r.request_type,
    status: r.status,
    requested_date: r.requested_date,
    fulfilled_date: r.fulfilled_date,
    rejection_reason: r.rejection_reason,
    replacement_assignment_status: r.replacement_assignment_status,
    replacement_donor: maskedDonor(r.replacement_donor_id),
    bloodbank_id: bank
      ? { name: bank.name, address: bank.address, contact_number: bank.contact_number, email: bank.email }
      : null
  };
}

/** The navbar only asks whether the person has an emergency request. */
export function emergencyCheckView(request) {
  const r = plain(request);
  return { _id: r._id, request_type: r.request_type };
}

/** A donor contact request as the viewer may see it: banks in full, others without the donor's details. */
export function maskContactRequest(contactRequest, role) {
  if (viewerSeesDonorDetails(role)) return contactRequest;
  const out = plain(contactRequest);
  const donor = out.donorId;
  out.donorId = {
    _id: idOf(donor),
    blood_type: donor && typeof donor === "object" && donor.blood_type ? donor.blood_type : null
  };
  return out;
}

export const RELAY_MAX_LENGTH = 300;

const LINK = /https?:|www\.|\b[a-z0-9-]+\.(com|in|org|net|co|me|io|info|app|link)\b/i;

/**
 * Checks a short message from a requester to the assigned donor. It refuses phone numbers (a run of 7 or more
 * digits, ignoring spaces, dashes, dots and brackets between them), email addresses and links, so the relay cannot
 * be used to swap contact details. Numbers written out in words are not caught.
 * Returns { ok: true, text } or { ok: false, error }.
 */
export function checkRelayText(raw) {
  if (typeof raw !== "string") return { ok: false, error: "Write a message" };
  const text = raw.replace(/\s+/g, " ").trim();
  if (text.length === 0) return { ok: false, error: "Write a message" };
  if (text.length > RELAY_MAX_LENGTH) return { ok: false, error: `Keep the message under ${RELAY_MAX_LENGTH + 1} characters` };
  const digitsJoined = text.replace(/(?<=\d)[\s\-.()]+(?=\d)/g, "");
  if (/\d{7,}/.test(digitsJoined)) return { ok: false, error: "Please do not include phone numbers. The blood bank will coordinate." };
  if (text.includes("@")) return { ok: false, error: "Please do not include email addresses." };
  if (LINK.test(text)) return { ok: false, error: "Please do not include links." };
  return { ok: true, text };
}
