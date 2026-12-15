"use client";
import { useEffect, useState } from "react";

const ROWS = [
  ["Doctor", "doctor_name"],
  ["Doctor reg. no.", "doctor_reg_no"],
  ["Hospital", "hospital_name"],
  ["Slip date", "slip_date"]
];

const STATUS_LABEL = {
  unverified: "Not verified yet",
  call_verified: "Verified by call",
  failed: "Verification failed"
};

const FLAG_LABEL = {
  possible_edit_or_template: "may be edited or a blank template",
  not_a_requisition: "may not be a blood requisition",
  hard_to_read: "is hard to read",
  unchecked: "could not be checked automatically"
};

function PhoneRow({ label, value }) {
  if (!value) return null;
  return (
    <p>
      <strong>{label}:</strong>{" "}
      <a className="text-blue-600 underline" href={`tel:${String(value).replace(/[^\d+]/g, "")}`}>{value}</a>
    </p>
  );
}

// Blood bank view of a phone-verified emergency request: details, slip and call outcome.
export default function SlipVerificationPanel({ request }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // Local copy so the change shows instantly, without reloading the whole list.
  const [status, setStatusState] = useState(request.bb_verification_status || "unverified");
  useEffect(() => {
    setStatusState(request.bb_verification_status || "unverified");
  }, [request.bb_verification_status]);
  const data = request.slip_data;
  if (!data) return null;
  const locked = request.status === "accepted";

  const setStatus = async (next) => {
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/requests/${request._id}/verification`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ status: next })
      });
      if (!res.ok) throw new Error((await res.json()).error || "Could not save");
      setStatusState(next);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mb-4 rounded border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
      <p className="mb-2 font-semibold">
        Doctor&apos;s slip &mdash;{" "}
        <span className={status === "call_verified" ? "rounded bg-green-100 px-2 py-0.5 text-green-800" : status === "failed" ? "rounded bg-red-100 px-2 py-0.5 text-red-800" : ""}>
          {status === "call_verified" ? "✓ " : status === "failed" ? "✗ " : ""}{STATUS_LABEL[status]}
        </span>
      </p>
      {request.slip_flags?.length > 0 && (
        <p className="mb-2 rounded bg-amber-100 px-2 py-1 text-xs font-medium text-amber-900">
          Automatic check: the slip image {request.slip_flags.map((f) => FLAG_LABEL[f] || f).join("; ")}. Look at it carefully and verify by call.
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1">
          {ROWS.map(([label, key]) => data[key] != null && (
            <p key={key}><strong>{label}:</strong> {String(data[key])}</p>
          ))}
          <PhoneRow label="Doctor phone" value={data.doctor_phone} />
          <PhoneRow label="Hospital phone" value={data.hospital_phone} />
          <PhoneRow label="Requester (verified on Telegram)" value={request.requester_verified_mobile} />
          <p className="pt-1 text-xs">These details were entered by the requester. Check them against the slip image, and call the doctor or hospital on the number above before accepting.</p>
          <p className="text-sm font-semibold">
            Current status:{" "}
            <span className={status === "call_verified" ? "text-green-700" : status === "failed" ? "text-red-700" : "text-yellow-700"}>
              {status === "call_verified"
                ? "✓ Marked as verified by call"
                : status === "failed"
                  ? "✗ Marked as verification failed"
                  : "Pending, not called yet"}
            </span>
          </p>
        </div>
        <a href={`/api/requests/${request._id}/slip`} target="_blank" rel="noopener noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/requests/${request._id}/slip`} alt="Doctor's requisition slip" className="max-h-72 rounded border bg-white object-contain" />
        </a>
      </div>
      {locked ? (
        <p className="mt-3 text-xs font-medium">Locked: this request is accepted, so the verification can no longer be changed.</p>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {status !== "call_verified" && (
            <button disabled={saving} onClick={() => setStatus("call_verified")} className="rounded bg-green-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50">Mark verified by call</button>
          )}
          {status !== "failed" && (
            <button disabled={saving} onClick={() => setStatus("failed")} className="rounded bg-red-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50">Verification failed</button>
          )}
          {status !== "unverified" && (
            <button disabled={saving} onClick={() => setStatus("unverified")} className="rounded bg-gray-200 px-3 py-1.5 text-xs font-medium text-gray-800 disabled:opacity-50">Reset</button>
          )}
        </div>
      )}
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </div>
  );
}
