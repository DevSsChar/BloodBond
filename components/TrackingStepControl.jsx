"use client";
import React, { useState } from "react";

const STEP_OPTIONS = [
  { value: 1, label: "Step 1 of 5: Request received" },
  { value: 2, label: "Step 2 of 5: Bank confirmed — sample needed" },
  { value: 3, label: "Step 3 of 5: Cross-match in progress" },
  { value: 4, label: "Step 4 of 5: Ready for pickup" }
];

export default function TrackingStepControl({ request, onUpdated, onError }) {
  const [step, setStep] = useState(request?.tracking?.step || request?.tracking_step || 1);
  const [owner, setOwner] = useState(request?.next_action_owner || request?.tracking?.next_action?.owner || "bank");
  const [text, setText] = useState(request?.next_action_text || "");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/requests/${request._id}/tracking`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tracking_step: Number(step),
          next_action_owner: owner,
          next_action_text: text.trim() || null
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not update tracking step");
      onUpdated?.(data.request);
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 pt-3 border-t border-[var(--border-color)] flex flex-wrap items-end gap-2">
      <label className="text-xs text-[var(--text-secondary)]">
        Progress
        <select
          value={step}
          onChange={(e) => setStep(Number(e.target.value))}
          className="mt-1 block px-2 py-1.5 rounded border border-[var(--border-color)] bg-[var(--card-background)] text-[var(--text-primary)] text-xs"
        >
          {STEP_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
      </label>

      <label className="text-xs text-[var(--text-secondary)]">
        Who acts next
        <select
          value={owner}
          onChange={(e) => setOwner(e.target.value)}
          className="mt-1 block px-2 py-1.5 rounded border border-[var(--border-color)] bg-[var(--card-background)] text-[var(--text-primary)] text-xs"
        >
          <option value="bank">Bank</option>
          <option value="family">Family</option>
          <option value="none">None</option>
        </select>
      </label>

      <label className="text-xs text-[var(--text-secondary)] flex-1 min-w-[200px]">
        Custom next action (optional)
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={240}
          placeholder="e.g. Send the patient's sample to Lakeshore Bank by 4 pm."
          className="mt-1 block w-full px-2 py-1.5 rounded border border-[var(--border-color)] bg-[var(--card-background)] text-[var(--text-primary)] text-xs"
        />
      </label>

      <button
        type="button"
        onClick={save}
        disabled={busy}
        className="px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-50"
      >
        {busy ? "Saving..." : "Update progress"}
      </button>
    </div>
  );
}
