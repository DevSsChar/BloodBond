import connectDB from "@/db/connectDB.mjs";
import AuditLog from "@/models/AuditLog.js";
import { buildEntry, verifyChain } from "@/lib/auditChain.js";
import { getFeatureFlags } from "@/lib/featureFlags.js";

const MAX_TRIES = 5;
const IDS_PER_ENTRY = 1000;

/**
 * Adds one entry to the end of the chain. Two writers at once can pick the same seq:
 * the unique index refuses the second, which then reads the new tail and tries again.
 * Throws if the entry cannot be written.
 */
export async function appendAudit(input) {
  await connectDB();
  for (let attempt = 0; attempt < MAX_TRIES; attempt += 1) {
    const last = await AuditLog.findOne().sort({ seq: -1 }).lean();
    const entry = buildEntry(last, input, new Date());
    try {
      await AuditLog.create(entry);
      return entry;
    } catch (err) {
      if (err?.code === 11000 && attempt < MAX_TRIES - 1) continue;
      throw err;
    }
  }
  throw new Error("Audit log is busy, please try again");
}

/** Who did it, taken from a User document. */
export function actorOf(user) {
  return { actor_user_id: user._id, actor_role: user.role, actor_name: user.name || null };
}

/**
 * Records that a bank or hospital saw or contacted donors. Does nothing when the feature is off.
 * Throws when it cannot write: callers must then refuse to show the details (fail closed).
 * `donorIds` may be long (a list page); it is split so no entry grows huge.
 */
export async function auditDonorAccess({ action, user, donorIds, meta }) {
  if (!getFeatureFlags().consentEnabled) return;
  const ids = [...new Set((donorIds || []).map(String))];
  if (ids.length === 0) return;
  for (let i = 0; i < ids.length; i += IDS_PER_ENTRY) {
    await appendAudit({
      action,
      ...actorOf(user),
      subject_donor_ids: ids.slice(i, i + IDS_PER_ENTRY),
      meta
    });
  }
}

/** Reads the whole log and checks the chain. For the verify script and tests. */
export async function verifyStoredChain() {
  await connectDB();
  const entries = await AuditLog.find().sort({ seq: 1 }).lean();
  return verifyChain(entries);
}
