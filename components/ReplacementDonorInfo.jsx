"use client";
import React, { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";

/** True when a donor has been assigned, whether the server sent the full donor (banks) or the masked one. */
export const hasAssignedDonor = (request) => Boolean(request?.replacement_donor_id || request?.replacement_donor);

const MAX = 300;

/**
 * The family's way to reach the assigned donor: a short message through BloodBond. The donor and the bank
 * get it as an in-app notice. No phone numbers are shown or accepted. Only the person who made the request can send.
 */
function RelayBox({ requestId }) {
  const { status } = useSession();
  const [sent, setSent] = useState(null); // null while loading, false when this user may not message
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (status !== "authenticated" || !requestId) return;
    let alive = true;
    fetch(`/api/donor-relay?requestId=${encodeURIComponent(requestId)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => alive && setSent(d ? d.messages : false))
      .catch(() => alive && setSent(false));
    return () => { alive = false; };
  }, [status, requestId]);

  if (status === "unauthenticated") {
    return (
      <p className="text-xs mt-2">
        <Link href="/login" className="underline">Sign in</Link> to send the donor a message.
      </p>
    );
  }
  if (status !== "authenticated" || sent === null || sent === false) return null;

  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/donor-relay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId, text })
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Could not send the message");
      setSent((prev) => [body.message, ...(prev || [])]);
      setText("");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={send} className="mt-3 space-y-2">
      <label className="block text-xs font-medium">
        Message the donor
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={MAX}
          rows={2}
          placeholder="For example: thank you, we will be at the bank by 5 pm."
          className="mt-1 w-full px-2 py-1.5 border border-[var(--border-color)] rounded bg-[var(--card-background)] text-[var(--text-primary)] text-sm"
        />
      </label>
      <p className="text-xs">Phone numbers, emails and links are not allowed. The blood bank will coordinate. ({text.length}/{MAX})</p>
      {error && <p className="text-xs text-red-600" role="alert">{error}</p>}
      <button
        type="submit"
        disabled={busy || text.trim().length === 0}
        className="px-3 py-1.5 rounded bg-[#ef4444] text-white text-xs disabled:opacity-50"
      >
        {busy ? "Sending..." : "Send message"}
      </button>
      {sent.length > 0 && (
        <ul className="text-xs space-y-1 pt-1">
          {sent.map((m) => (
            <li key={m._id}>Sent {new Date(m.created_at).toLocaleString()}: {m.text}</li>
          ))}
        </ul>
      )}
    </form>
  );
}

/**
 * The assigned donor on a request. Banks get the full details from the server and see them as before.
 * Everyone else gets only that a donor has confirmed, with a way to send a message.
 */
export default function ReplacementDonorInfo({ request }) {
  if (request.replacement_donor) {
    const bloodType = request.replacement_donor.blood_type;
    return (
      <>
        <p>A donor{bloodType ? ` (${bloodType})` : ""} has confirmed. The blood bank will coordinate.</p>
        {request.replacement_assignment_status === "assigned" && <RelayBox requestId={request._id} />}
      </>
    );
  }
  const d = request.replacement_donor_id;
  return (
    <>
      <p><strong>Name:</strong> {d?.user_id?.name || d?.name || "N/A"}</p>
      <p><strong>Email:</strong> {d?.user_id?.email || d?.email || "N/A"}</p>
      <p><strong>Phone:</strong> {d?.user_id?.mobile_number || d?.mobile_number || "N/A"}</p>
    </>
  );
}
