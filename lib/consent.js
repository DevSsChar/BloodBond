import connectDB from "@/db/connectDB.mjs";
import ConsentRecord from "@/models/ConsentRecord.js";
import { appendAudit, actorOf } from "@/lib/audit.js";
import { getFeatureFlags } from "@/lib/featureFlags.js";
import { NOTICE_VERSION, PURPOSE_IDS } from "@/lib/consentNotices.js";
import { isErasureRequest } from "@/lib/consentRules.js";

/** Current state per purpose for one donor: { personal_data: { status, ... } | null, ... }. */
export async function getConsents(donorId) {
  await connectDB();
  const rows = await ConsentRecord.find({ donor_id: donorId }).lean();
  const byPurpose = Object.fromEntries(PURPOSE_IDS.map((p) => [p, null]));
  for (const row of rows) byPurpose[row.purpose] = row;
  return byPurpose;
}

/**
 * True only when the donor has given this consent. Nothing calls it yet: features built later
 * (health card, camp invitations) use it. With the feature off it always returns true.
 */
export async function hasConsent(donorId, purpose) {
  if (!getFeatureFlags().consentEnabled) return true;
  await connectDB();
  const row = await ConsentRecord.findOne({ donor_id: donorId, purpose }).lean();
  return row?.status === "granted";
}

/**
 * Gives or withdraws one consent. The audit entry is written first: if it cannot be written
 * the consent is not changed. Withdrawing the base consent also flags the record for erasure.
 */
export async function setConsent({ donor, user, purpose, granted, language, source }) {
  await connectDB();
  const now = new Date();
  await appendAudit({
    action: granted ? "consent_granted" : "consent_withdrawn",
    ...actorOf(user),
    subject_donor_ids: [donor._id],
    purpose,
    notice_version: NOTICE_VERSION,
    meta: { language, source }
  });

  const erasure = isErasureRequest(purpose, granted);
  const set = {
    user_id: user._id,
    status: granted ? "granted" : "withdrawn",
    notice_version: NOTICE_VERSION,
    notice_language: language,
    source
  };
  if (granted) {
    set.granted_at = now;
    set.erasure_requested_at = null;
  } else {
    set.withdrawn_at = now;
    if (erasure) set.erasure_requested_at = now;
  }
  const record = await ConsentRecord.findOneAndUpdate(
    { donor_id: donor._id, purpose },
    { $set: set, $setOnInsert: { donor_id: donor._id, purpose } },
    { upsert: true, new: true }
  ).lean();
  return { record, erasureRequested: erasure };
}
