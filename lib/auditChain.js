// Pure hash-chain rules for the audit log. Imports only node:crypto, so lib/auditChain.selfcheck.js runs on plain node.
import { createHash } from "node:crypto";

export const GENESIS_HASH = "0".repeat(64);

// Everything in an entry that is covered by the hash. Contact details never go in here.
const PAYLOAD_FIELDS = [
  "action", "actor_user_id", "actor_role", "actor_name",
  "subject_donor_ids", "purpose", "notice_version", "meta"
];

/** JSON with sorted keys, so the same data always gives the same text. Dates become ISO text, ids become hex text. */
export function canonical(value) {
  return JSON.stringify(normalise(value));
}

function normalise(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    if (typeof value.toHexString === "function") return value.toHexString();
    if (Array.isArray(value)) return value.map(normalise);
    const out = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] === undefined) continue;
      out[key] = normalise(value[key]);
    }
    return out;
  }
  return value;
}

function payloadOf(entry) {
  const payload = {};
  for (const field of PAYLOAD_FIELDS) {
    if (entry[field] !== undefined && entry[field] !== null) payload[field] = entry[field];
  }
  return payload;
}

/** Hash of one entry: its position, the previous hash, its time and its payload. */
export function hashEntry(entry) {
  const text = [entry.seq, entry.prev_hash, canonical(entry.created_at), canonical(payloadOf(entry))].join("|");
  return createHash("sha256").update(text).digest("hex");
}

/** The entry that follows `prev` (or the first one when prev is null). */
export function buildEntry(prev, input, now = new Date()) {
  const entry = {
    ...payloadOf(input),
    seq: prev ? prev.seq + 1 : 1,
    prev_hash: prev ? prev.hash : GENESIS_HASH,
    created_at: now
  };
  entry.hash = hashEntry(entry);
  return entry;
}

/** Checks a whole log from the first entry. Returns { ok, count } or { ok:false, at, reason }. */
export function verifyChain(entries) {
  const sorted = [...entries].sort((a, b) => a.seq - b.seq);
  let prevHash = GENESIS_HASH;
  for (let i = 0; i < sorted.length; i += 1) {
    const e = sorted[i];
    if (e.seq !== i + 1) return { ok: false, at: e.seq, reason: "seq_gap" };
    if (e.prev_hash !== prevHash) return { ok: false, at: e.seq, reason: "prev_hash_mismatch" };
    if (hashEntry(e) !== e.hash) return { ok: false, at: e.seq, reason: "hash_mismatch" };
    prevHash = e.hash;
  }
  return { ok: true, count: sorted.length };
}
