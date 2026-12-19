"use client";
import React, { useEffect, useState } from "react";
import ProtectedRoute from "@/components/ProtectedRoute";
import { useConsentConfig } from "@/components/ConsentPanel";

const LABELS = {
  donor_details_viewed: "Viewed donor contact details",
  donor_contacted: "Contacted a donor"
};
const WHERE = {
  donor_search: "Donor search",
  contact_request: "Contact request",
  contact_requests_sent: "Sent contact requests",
  drive_registrations: "Drive registrations",
  blood_requests: "Blood requests",
  auto_replacement: "Automatic replacement donor",
  shortage_replacement: "Replacement donor for a shortage"
};

function AccessLog() {
  const config = useConsentConfig();
  const [state, setState] = useState({ loading: true, error: "", entries: [] });

  useEffect(() => {
    if (!config.loaded || !config.enabled) return;
    let alive = true;
    fetch("/api/audit/org", { cache: "no-store" })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error || "Could not load");
        return body;
      })
      .then((d) => alive && setState({ loading: false, error: "", entries: d.entries || [] }))
      .catch((e) => alive && setState({ loading: false, error: e.message, entries: [] }));
    return () => { alive = false; };
  }, [config.loaded, config.enabled]);

  if (!config.loaded) return null;
  return (
    <div className="max-w-4xl mx-auto py-10 px-4">
      <h1 className="text-3xl font-bold text-[var(--text-primary)] mb-2">Donor access log</h1>
      <p className="text-sm text-[var(--text-secondary)] mb-6">
        Every time your account viewed or contacted donors. Donors can see these entries too.
      </p>
      {!config.enabled && <p className="text-[var(--text-secondary)]">The access log is not switched on.</p>}
      {config.enabled && state.error && <p className="text-red-600">{state.error}</p>}
      {config.enabled && !state.loading && !state.error && state.entries.length === 0 && (
        <p className="text-[var(--text-secondary)]">Nothing recorded yet.</p>
      )}
      {state.entries.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-[var(--border-color)]">
          <table className="w-full text-sm text-left">
            <thead className="bg-[var(--card-background)] text-[var(--text-secondary)]">
              <tr><th className="p-3">#</th><th className="p-3">What</th><th className="p-3">Donors</th><th className="p-3">Where</th><th className="p-3">When</th></tr>
            </thead>
            <tbody>
              {state.entries.map((e) => (
                <tr key={e.seq} className="border-t border-[var(--border-color)] text-[var(--text-primary)]">
                  <td className="p-3">{e.seq}</td>
                  <td className="p-3">{LABELS[e.action] || e.action}</td>
                  <td className="p-3">{e.donors}</td>
                  <td className="p-3">{WHERE[e.where] || e.where || "-"}</td>
                  <td className="p-3">{new Date(e.at).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function AccessLogPage() {
  return (
    <ProtectedRoute allowedRoles={["bloodbank_admin", "hospital"]}>
      <AccessLog />
    </ProtectedRoute>
  );
}
