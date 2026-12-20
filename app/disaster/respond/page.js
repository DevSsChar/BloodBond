"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus, ShieldAlert, Trash2, Truck, Users } from "lucide-react";

const BLOOD_TYPES = ["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"];
const COMPONENTS = ["whole_blood", "rbc", "ffp", "rdp", "sdp"];

export default function DisasterRespondPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [bagInputs, setBagInputs] = useState({});

  const [urgency, setUrgency] = useState("within_1h");
  const [patientCount, setPatientCount] = useState(6);
  const [items, setItems] = useState([
    { blood_type: "A+", component: "whole_blood", units_requested: 5 },
    { blood_type: "A-", component: "whole_blood", units_requested: 4 },
    { blood_type: "B+", component: "whole_blood", units_requested: 2 }
  ]);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/disaster/active", { cache: "no-store" });
      const json = await res.json();
      setData(json);
    } catch {
      setError("Could not load disaster status.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [load]);

  const activeEvent = data?.events?.[0];

  const submitDemand = async (e) => {
    e.preventDefault();
    if (!activeEvent) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/disaster/respond/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event_id: activeEvent._id,
          urgency,
          patient_count: Number(patientCount),
          client_request_id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : undefined,
          items
        })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not submit batch demand.");
      setNotice("Batch demand sent to central control & triage-scored.");
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleAllocationAction = async (allocId, action) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const body = { action };
      if (action === "dispatch") body.bag_numbers = bagInputs[allocId] || "";
      const res = await fetch(`/api/disaster/respond/allocation/${allocId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `Failed to ${action}.`);
      setNotice(action === "dispatch" ? "Units dispatched with bag numbers." : "Delivery confirmed.");
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleApproveWave = async (waveId) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/disaster/respond/donor-wave/${waveId}`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to approve donor wave.");
      setNotice(`Donor wave sent (${json.wave?.notified_count || 0} donors notified).`);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleDonorStatus = async (waveId, donorName, status) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/disaster/respond/donor-wave/${waveId}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ donor_name: donorName, status })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to update donor status.");
      setNotice(`Marked ${donorName} as ${status.replace("_", " ")} (blood bank notified).`);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <main className="p-6 text-sm text-gray-500">Loading emergency console…</main>;
  }

  if (!data?.role) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl border border-gray-200 dark:border-gray-800 p-6 space-y-2 text-center">
          <h1 className="font-bold text-lg">Hospital / Blood Bank Login Required</h1>
          <p className="text-sm text-gray-500">Sign in with a verified hospital or blood bank account to respond to active Disaster Mode alerts.</p>
          <Link href="/login" className="inline-block mt-2 rounded-lg bg-red-600 text-white px-4 py-2 text-sm font-semibold">Go to Login</Link>
        </div>
      </main>
    );
  }

  if (!activeEvent) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl border border-gray-200 dark:border-gray-800 p-6 space-y-2 text-center">
          <h1 className="font-bold text-lg">No Active Disaster Mode Nearby</h1>
          <p className="text-sm text-gray-500">
            Signed in as <strong>{data.profile?.name || data.role}</strong>. You will see a red banner automatically if an emergency is activated within range.
          </p>
        </div>
      </main>
    );
  }

  const isHospital = data.role === "hospital";
  const allocations = data.allocations || [];
  const requests = data.requests || [];
  const donorWaves = data.donorWaves || [];
  const notifications = data.notifications || [];
  const waveDonatedByGroup = {};
  for (const w of donorWaves) {
    const c = (w.donors || []).filter((d) => d.status === "donated").length;
    if (c > 0) waveDonatedByGroup[w.blood_type] = (waveDonatedByGroup[w.blood_type] || 0) + c;
  }

  return (
    <main className="min-h-screen bg-gray-50 dark:bg-gray-950 p-4 md:p-6 space-y-5">
      <div className="rounded-xl bg-red-600 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2 shadow">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <ShieldAlert className="w-5 h-5" />
          <span>{activeEvent.title} · {activeEvent.distance_km} km away ({activeEvent.radius_km} km zone)</span>
        </div>
        <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-semibold">
          {isHospital ? "Hospital" : "Blood Bank"}: {data.profile?.name}
        </span>
      </div>

      <div className="max-w-5xl mx-auto space-y-5">
        {error && <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        {notice && <div className="rounded-lg border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-700">{notice}</div>}

        {isHospital ? (
          <>
            <form onSubmit={submitDemand} className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4 space-y-3">
              <h2 className="font-semibold text-sm">Submit Batch Blood Demand</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-medium text-gray-600 dark:text-gray-300 mb-1">Urgency</label>
                  <select value={urgency} onChange={(e) => setUrgency(e.target.value)} className="w-full rounded border px-2.5 py-2 dark:bg-gray-800 dark:border-gray-700">
                    <option value="now">Immediate (Now)</option>
                    <option value="within_1h">Within 1 hour</option>
                    <option value="within_6h">Within 6 hours</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-gray-600 dark:text-gray-300 mb-1">Patients in Batch</label>
                  <input type="number" min="1" value={patientCount} onChange={(e) => setPatientCount(e.target.value)} className="w-full rounded border px-2.5 py-2 dark:bg-gray-800 dark:border-gray-700" />
                </div>
              </div>
              <div className="space-y-2">
                <div className="text-xs font-medium text-gray-600 dark:text-gray-300">Blood Units Needed</div>
                {items.map((item, idx) => (
                  <div key={idx} className="flex flex-wrap items-center gap-2 text-xs">
                    <select value={item.blood_type} onChange={(e) => setItems(items.map((x, i) => i === idx ? { ...x, blood_type: e.target.value } : x))} className="rounded border px-2 py-1.5 dark:bg-gray-800 dark:border-gray-700">
                      {BLOOD_TYPES.map((bt) => <option key={bt}>{bt}</option>)}
                    </select>
                    <select value={item.component} onChange={(e) => setItems(items.map((x, i) => i === idx ? { ...x, component: e.target.value } : x))} className="rounded border px-2 py-1.5 dark:bg-gray-800 dark:border-gray-700">
                      {COMPONENTS.map((c) => <option key={c} value={c}>{c.toUpperCase()}</option>)}
                    </select>
                    <input type="number" min="1" value={item.units_requested} onChange={(e) => setItems(items.map((x, i) => i === idx ? { ...x, units_requested: Number(e.target.value) } : x))} className="w-20 rounded border px-2 py-1.5 dark:bg-gray-800 dark:border-gray-700" />
                    {items.length > 1 && (
                      <button type="button" onClick={() => setItems(items.filter((_, i) => i !== idx))} className="text-red-600 p-1"><Trash2 className="w-3.5 h-3.5" /></button>
                    )}
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => setItems([...items, { blood_type: "O+", component: "whole_blood", units_requested: 2 }])} className="inline-flex items-center gap-1 rounded border px-2.5 py-1.5 text-xs">
                  <Plus className="w-3.5 h-3.5" /> Add Item
                </button>
                <button type="submit" disabled={busy} className="rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold px-4 py-1.5 text-xs disabled:opacity-50">
                  Send Batch Demand
                </button>
              </div>
            </form>

            <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4 space-y-3">
              <h2 className="font-semibold text-sm flex items-center gap-1.5"><Truck className="w-4 h-4 text-blue-500" /> Incoming Units for Your Hospital</h2>
              {allocations.length === 0 ? (
                <p className="text-xs text-gray-500">No allocations assigned yet. Central control will match stock shortly.</p>
              ) : (
                allocations.map((a) => (
                  <div key={a._id} className="rounded-lg border border-gray-200 dark:border-gray-800 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-semibold">{a.units} {a.blood_type} {a.component.toUpperCase()} from {a.from_bank_name}</div>
                      <div className="text-gray-500 uppercase">Status: {a.status}{a.bag_numbers?.length ? ` · Bags: ${a.bag_numbers.join(", ")}` : ""}</div>
                    </div>
                    {a.status === "dispatched" && (
                      <button disabled={busy} onClick={() => handleAllocationAction(a._id, "deliver")} className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-3 py-1.5">
                        Confirm Delivered
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4 space-y-2">
              <h2 className="font-semibold text-sm">Your Submitted Batches</h2>
              {requests.length === 0 ? <p className="text-xs text-gray-500">No batches submitted yet.</p> : requests.map((r) => (
                <div key={r._id} className="rounded-lg border border-gray-200 dark:border-gray-800 p-3 text-xs flex flex-wrap justify-between gap-2">
                  <span>
                    {r.items.map((i) => {
                      const shortAfterDlvd = Math.max(0, i.units_requested - i.units_delivered);
                      const covered = Math.min(waveDonatedByGroup[i.blood_type] || 0, shortAfterDlvd);
                      const left = shortAfterDlvd - covered;
                      return covered > 0
                        ? `${i.units_requested} ${i.blood_type} ${i.component.toUpperCase()} (${i.units_delivered} dlvd, ${covered} wave donated, ${left} left)`
                        : `${i.units_requested} ${i.blood_type} ${i.component.toUpperCase()} (${i.units_delivered}/${i.units_requested} dlvd)`;
                    }).join(" · ")}
                  </span>
                  <span className="font-semibold text-red-700">Score {r.priority_score} · {r.status.toUpperCase()}</span>
                </div>
              ))}
            </div>

            <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4 space-y-3">
              <h2 className="font-semibold text-sm flex items-center gap-1.5"><Users className="w-4 h-4 text-amber-500" /> Donor Wave Arrival Tracker (Notifies Blood Bank)</h2>
              {donorWaves.length === 0 ? (
                <p className="text-xs text-gray-500">No sent donor waves for this event yet.</p>
              ) : (
                donorWaves.map((w) => (
                  <div key={w._id} className="rounded-lg border border-amber-200 dark:border-amber-900 p-3 text-xs space-y-2">
                    <div className="font-semibold">{w.blood_type} wave · from {w.blood_bank_name} ({w.notified_count} notified)</div>
                    {(w.donors || []).length === 0 ? (
                      <div className="text-gray-500">No donors tracked on this wave.</div>
                    ) : (
                      (w.donors || []).map((d) => (
                        <div key={d.name} className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 dark:border-gray-800 pt-2">
                          <span><strong>{d.name}</strong> · <span className="uppercase font-semibold">{d.status.replace("_", " ")}</span></span>
                          <div className="flex gap-1.5 items-center">
                            {d.status === "donated" ? (
                              <span className="rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200 px-2.5 py-1 font-semibold">
                                ✓ Donated (Bank Notified)
                              </span>
                            ) : (
                              <>
                                <button disabled={busy} onClick={() => handleDonorStatus(w._id, d.name, "arrived")} className={`rounded px-2 py-1 font-semibold ${d.status === "arrived" ? "bg-blue-700 text-white" : "bg-blue-600 text-white"}`}>Arrived</button>
                                <button disabled={busy} onClick={() => handleDonorStatus(w._id, d.name, "donated")} className="rounded bg-emerald-600 text-white px-2 py-1 font-semibold">Donated</button>
                                <button disabled={busy} onClick={() => handleDonorStatus(w._id, d.name, "no_show")} className="rounded border px-2 py-1">No Show</button>
                              </>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                ))
              )}
            </div>
          </>
        ) : (
          <>
            {notifications.length > 0 && (
              <div className="rounded-xl bg-white dark:bg-gray-900 border border-blue-200 dark:border-blue-900 p-4 space-y-2">
                <h2 className="font-semibold text-sm text-blue-700 dark:text-blue-300">Notifications (Donor Wave Updates)</h2>
                {notifications.map((n) => (
                  <div key={n._id} className="rounded-lg border border-gray-200 dark:border-gray-800 p-2.5 text-xs">
                    <div className="font-semibold">{n.title}</div>
                    <div className="text-gray-600 dark:text-gray-300">{n.message}</div>
                  </div>
                ))}
              </div>
            )}

            <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4 space-y-3">
              <h2 className="font-semibold text-sm flex items-center gap-1.5"><Truck className="w-4 h-4 text-blue-500" /> Outgoing Dispatches Assigned to Your Bank</h2>
              {allocations.length === 0 ? (
                <p className="text-xs text-gray-500">No dispatches assigned to your bank yet.</p>
              ) : (
                allocations.map((a) => (
                  <div key={a._id} className="rounded-lg border border-gray-200 dark:border-gray-800 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-semibold">{a.units} {a.blood_type} {a.component.toUpperCase()} → {a.to_hospital_name} ({a.distance_km} km)</div>
                      <div className="text-gray-500 uppercase">Status: {a.status}{a.bag_numbers?.length ? ` · Bags: ${a.bag_numbers.join(", ")}` : ""}</div>
                    </div>
                    {a.status === "approved" && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          value={bagInputs[a._id] || ""}
                          onChange={(e) => setBagInputs({ ...bagInputs, [a._id]: e.target.value })}
                          placeholder="Bag numbers (e.g. GJ-VAD-101)"
                          className="rounded border px-2.5 py-1.5 w-48 dark:bg-gray-800 dark:border-gray-700"
                        />
                        <button disabled={busy} onClick={() => handleAllocationAction(a._id, "dispatch")} className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold px-3 py-1.5">
                          Dispatch
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4 space-y-3">
              <h2 className="font-semibold text-sm flex items-center gap-1.5"><Users className="w-4 h-4 text-amber-500" /> Donor Call Waves for Your Bank</h2>
              {donorWaves.length === 0 ? (
                <p className="text-xs text-gray-500">No donor call waves suggested for your bank.</p>
              ) : (
                donorWaves.map((w) => (
                  <div key={w._id} className="rounded-lg border border-amber-200 dark:border-amber-900 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-semibold">{w.blood_type} Donor Wave ({w.radius_km} km)</div>
                      <div className="text-gray-500 uppercase">Status: {w.status}{w.status === "sent" ? ` · ${w.notified_count} notified` : ""}</div>
                      {w.status === "sent" && (w.donors || []).length > 0 ? (
                        <div className="text-emerald-700 dark:text-emerald-300 font-medium">
                          {w.donors.map((d) => `${d.name} (${d.status.replace("_", " ")})`).join(" · ")}
                        </div>
                      ) : w.status === "sent" && w.notified_donor_names?.length > 0 && (
                        <div className="text-emerald-700 dark:text-emerald-300 font-medium">
                          Sent to: {w.notified_donor_names.join(", ")}
                        </div>
                      )}
                    </div>
                    {w.status === "suggested" && (
                      <button disabled={busy} onClick={() => handleApproveWave(w._id)} className="rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold px-3 py-1.5">
                        Approve & Notify Donors
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </>
        )}
      </div>
    </main>
  );
}
