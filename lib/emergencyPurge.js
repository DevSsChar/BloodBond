import BloodRequest from "@/models/BloodRequest.js";
import EmergencySlip from "@/models/EmergencySlip.js";
import PhoneVerification from "@/models/PhoneVerification.js";

export const PURGE_DELAY_MS = 24 * 60 * 60 * 1000;
const STALE_PENDING_MS = 7 * 24 * 60 * 60 * 1000;

// Everything personal on a gated request. The anonymised shell (blood type,
// units, status, dates) stays so inventory logs and references keep working.
const PII_RESET = {
  emergency_contact_name: null,
  emergency_contact_mobile: null,
  emergency_requester_name: null,
  emergency_requester_email: null,
  emergency_requester_phone: null,
  relation_to_patient: null,
  emergency_details: null,
  hospital_location: null,
  user_latitude: null,
  user_longitude: null,
  requester_verified_mobile: null,
  slip_data: null,
  slip_flags: [],
  slip_id: null,
  verification_id: null
};

/** When a gated request is accepted/rejected start the 24h clock; if it is reopened, stop it. */
export function purgeAfterFor(status, now = new Date()) {
  return status === "accepted" || status === "rejected"
    ? new Date(now.getTime() + PURGE_DELAY_MS)
    : null;
}

export async function purgeRequest(request) {
  // Stored files/records first, so a failure leaves the request retryable.
  await EmergencySlip.deleteMany({ $or: [{ request_id: request._id }, { _id: request.slip_id }] });
  if (request.verification_id) await PhoneVerification.deleteMany({ _id: request.verification_id });
  await BloodRequest.updateOne(
    { _id: request._id },
    { $set: { ...PII_RESET, purge_after: null, pii_purged_at: new Date() } }
  );
}

export async function purgeDueRequests(limit = 50, now = new Date()) {
  const due = await BloodRequest.find({
    pii_purged_at: null,
    slip_id: { $ne: null },
    $or: [
      { purge_after: { $lte: now } },
      // Never actioned: do not keep a stranger's data indefinitely.
      { purge_after: null, status: { $in: ["pending", "shortage_pending"] }, requested_date: { $lte: new Date(now.getTime() - STALE_PENDING_MS) } }
    ]
  }).limit(limit);

  let purged = 0;
  let failed = 0;
  for (const request of due) {
    try {
      await purgeRequest(request);
      purged += 1;
    } catch (err) {
      failed += 1;
      console.error("purge failed", request._id.toString(), err.message);
    }
  }
  return { due: due.length, purged, failed };
}
