"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Download,
  LogOut,
  MapPin,
  Plus,
  Radio,
  ShieldAlert,
  Sparkles,
  Trash2,
  Truck,
  Users
} from "lucide-react";

const DisasterMap = dynamic(() => import("./DisasterMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[360px] rounded-xl border border-gray-200 dark:border-gray-800 flex items-center justify-center text-sm text-gray-500">
      Loading OpenStreetMap…
    </div>
  )
});

const BLOOD_TYPES = ["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"];
const COMPONENTS = ["rbc", "whole_blood", "ffp", "rdp", "sdp"];

// Extracts lat/lng from common Google Maps URLs (@lat,lng, ?q=lat,lng, ll=lat,lng) or plain "lat, lng".
function parseLocationLink(input) {
  const s = String(input || "").trim();
  if (!s) return null;
  const patterns = [
    /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|ll|query|center)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/i,
    /\/(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
    /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/
  ];
  for (const re of patterns) {
    const m = s.match(re);
    if (!m) continue;
    const lat = Number(m[1]);
    const lng = Number(m[2]);
    if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      return { lat: lat.toFixed(4), lng: lng.toFixed(4) };
    }
  }
  return null;
}

function downloadReportCsv(report) {
  if (!report) return;
  const rows = [
    ["Metric", "Value"],
    ["Event", report.title],
    ["Total Requested", report.total_requested],
    ["Total Moved", report.total_moved],
    ["Wave Donations (pending screening)", `${report.wave_donations || 0}${Object.keys(report.wave_donations_by_group || {}).length ? ` (${Object.entries(report.wave_donations_by_group).map(([bt, n]) => `${n} ${bt}`).join(", ")})` : ""}`],
    ["Fulfillment %", `${report.fulfillment_pct}%`],
    ["Avg Request-to-Delivery (min)", report.avg_request_to_delivery_min ?? "N/A"],
    ["Unmet Gaps", (report.unmet_gaps || []).map((g) => `${g.units} ${g.blood_type} ${g.component}`).join("; ") || "None"],
    ["Linked Transfer IDs", (report.linked_transfer_ids || []).join("; ") || "None"],
    ["Generated At", report.generated_at]
  ];
  const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `sbtc-closeout-${report.event_id || "report"}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function DisasterConsole({ session, onLogout }) {
  const [events, setEvents] = useState([]);
  const [activeId, setActiveId] = useState("");
  const [snapshot, setSnapshot] = useState(null);
  const [live, setLive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [unmetGaps, setUnmetGaps] = useState([]);
  const [bagInputs, setBagInputs] = useState({});

  // Trigger event form (Kochi defaults for quick testing)
  const [showTrigger, setShowTrigger] = useState(false);
  const [evMapLink, setEvMapLink] = useState("");
  const [evForm, setEvForm] = useState({
    title: "Bus accident near Kochi",
    type: "accident",
    lat: "9.9816",
    lng: "76.2999",
    radius_km: "50",
    estimated_injured: "40"
  });

  // Batch demand form
  const [reqMapLink, setReqMapLink] = useState("");
  const [reqForm, setReqForm] = useState({
    hospital_name: "Hospital A (Ernakulam)",
    lat: "9.99",
    lng: "76.30",
    urgency: "within_1h",
    patient_count: "12"
  });
  const [reqItems, setReqItems] = useState([
    { blood_type: "O+", component: "rbc", units_requested: 8 },
    { blood_type: "O-", component: "rbc", units_requested: 4 },
    { blood_type: "O+", component: "ffp", units_requested: 6 }
  ]);

  const loadEvents = useCallback(async () => {
    const res = await fetch("/api/disaster/events", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    const list = data.events || [];
    setEvents(list);
    setActiveId((prev) => prev || list[0]?._id || "");
    if (list.length === 0) setShowTrigger(true);
  }, []);

  const refreshSnapshot = useCallback(async (id) => {
    if (!id) return;
    const res = await fetch(`/api/disaster/events/${id}`, { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    setSnapshot(data);
  }, []);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  // Live SSE updates for the selected event
  useEffect(() => {
    if (!activeId) return;
    refreshSnapshot(activeId);

    const es = new EventSource(`/api/disaster/events/${activeId}/stream`);
    es.onopen = () => setLive(true);
    es.onmessage = (msg) => {
      try {
        setSnapshot(JSON.parse(msg.data));
        setLive(true);
      } catch {}
    };
    es.onerror = () => setLive(false);

    return () => {
      es.close();
      setLive(false);
    };
  }, [activeId, refreshSnapshot]);

  const runAction = async (fn, okMsg) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
      if (okMsg) setNotice(okMsg);
      await loadEvents();
      if (activeId) await refreshSnapshot(activeId);
    } catch (err) {
      setError(err.message || "Action failed.");
    } finally {
      setBusy(false);
    }
  };

  const applyMapLink = (value, setLink, setForm) => {
    setLink(value);
    const parsed = parseLocationLink(value);
    if (parsed) {
      setForm((prev) => ({ ...prev, lat: parsed.lat, lng: parsed.lng }));
      setError("");
      setNotice(`Location detected: ${parsed.lat}, ${parsed.lng}`);
    }
  };

  const useCurrentLocation = (setLink, setForm) => {
    if (!navigator.geolocation) {
      setError("Location access is not supported in this browser. Paste a Google Maps link instead.");
      return;
    }
    setError("");
    setNotice("Getting your current location…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(4);
        const lng = pos.coords.longitude.toFixed(4);
        setForm((prev) => ({ ...prev, lat, lng }));
        setLink(`${lat}, ${lng}`);
        setNotice(`Location set from GPS: ${lat}, ${lng}`);
      },
      () => setError("Could not read your location. Allow location permission or paste a Google Maps link.")
    );
  };

  const handleTriggerEvent = (e) => {
    e.preventDefault();
    runAction(async () => {
      const res = await fetch("/api/disaster/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...evForm,
          lat: Number(evForm.lat),
          lng: Number(evForm.lng),
          radius_km: Number(evForm.radius_km),
          estimated_injured: Number(evForm.estimated_injured)
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to trigger event.");
      setActiveId(data.event._id);
      setShowTrigger(false);
    }, "Disaster Mode activated.");
  };

  const handleSubmitDemand = (e) => {
    e.preventDefault();
    if (!activeId) return;
    runAction(async () => {
      const res = await fetch("/api/disaster/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event_id: activeId,
          ...reqForm,
          lat: Number(reqForm.lat),
          lng: Number(reqForm.lng),
          patient_count: Number(reqForm.patient_count),
          client_request_id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : undefined,
          items: reqItems
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to log batch demand.");
    }, "Batch demand logged & triage-scored.");
  };

  const handleSuggest = () => {
    if (!activeId) return;
    runAction(async () => {
      const res = await fetch("/api/disaster/allocations/suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event_id: activeId })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to suggest allocations.");
      setUnmetGaps(data.unmetGaps || []);
    }, "Allocation plan computed (safety floors protected).");
  };

  const handleAllocAction = (allocId, action) => {
    runAction(async () => {
      const body = { action };
      if (action === "dispatch") body.bag_numbers = bagInputs[allocId] || "";
      const res = await fetch(`/api/disaster/allocations/${allocId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Failed to ${action}.`);
    }, `Allocation ${action}d.`);
  };

  const handleApproveWave = (waveId) => {
    runAction(async () => {
      const res = await fetch(`/api/disaster/donor-waves/${waveId}/approve`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to approve donor wave.");
    }, "Donor wave approved & notified.");
  };

  const handleCloseEvent = () => {
    if (!activeId || !confirm("End Disaster Mode and generate the SBTC close-out report?")) return;
    runAction(async () => {
      const res = await fetch(`/api/disaster/events/${activeId}/close`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to close event.");
    }, "Disaster Mode closed. Close-out report ready.");
  };

  const event = snapshot?.event;
  const banks = snapshot?.banks || [];
  const requests = snapshot?.requests || [];
  const allocations = snapshot?.allocations || [];
  const donorWaves = snapshot?.donorWaves || [];
  const shortages = snapshot?.shortages || [];
  const waveDonationsTotal = snapshot?.waveDonationsTotal || 0;
  const waveDonationsByGroup = snapshot?.waveDonationsByGroup || {};

  const totalDemand = requests.reduce(
    (s, r) => s + (r.items || []).reduce((x, i) => x + (i.units_requested || 0), 0),
    0
  );
  const totalUsable = banks.reduce(
    (s, b) => s + (b.summary || []).reduce((x, g) => x + (g.usable || 0), 0),
    0
  );
  const inTransit = allocations
    .filter((a) => a.status === "dispatched")
    .reduce((s, a) => s + (a.units || 0), 0);
  const delivered = allocations
    .filter((a) => a.status === "delivered")
    .reduce((s, a) => s + (a.units || 0), 0);
  const remainingDemand = Math.max(0, totalDemand - delivered - waveDonationsTotal);

  return (
    <main className="min-h-screen bg-gray-50 dark:bg-gray-950 p-4 md:p-6 space-y-5">
      {/* Live Top Banner */}
      <div className={`rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow text-white ${event?.status === "closed" ? "bg-gray-700" : "bg-red-600"}`}>
        <div className="flex items-center gap-2 text-sm font-semibold">
          <ShieldAlert className="w-5 h-5 shrink-0" />
          <span>
            {event
              ? `${event.status === "active" ? "DISASTER MODE LIVE" : "CLOSED"} · ${event.title} (${event.radius_km} km · ${event.estimated_injured || 0} injured)`
              : "Disaster Command Central Control · No event selected"}
          </span>
          {event?.status === "active" && (
            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ${live ? "bg-emerald-500/30" : "bg-white/20"}`}>
              <Radio className="w-3 h-3" /> {live ? "LIVE SSE" : "Connecting"}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 bg-white/15 rounded-full px-2.5 py-1">
            <CheckCircle2 className="w-3.5 h-3.5" /> {session.username}
          </span>
          <button
            onClick={() => setShowTrigger((v) => !v)}
            className="bg-white/20 hover:bg-white/30 font-semibold rounded-lg px-2.5 py-1"
          >
            {showTrigger ? "Hide Form" : "+ New Event"}
          </button>
          {event?.status === "active" && (
            <button
              onClick={handleCloseEvent}
              disabled={busy}
              className="bg-gray-900 hover:bg-black text-white font-semibold rounded-lg px-2.5 py-1 disabled:opacity-50"
            >
              End Event
            </button>
          )}
          <button
            onClick={onLogout}
            className="inline-flex items-center gap-1 bg-white text-red-700 hover:bg-red-50 font-semibold rounded-lg px-2.5 py-1"
          >
            <LogOut className="w-3.5 h-3.5" /> Lock
          </button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto space-y-5">
        {error && <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        {notice && <div className="rounded-lg border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-700">{notice}</div>}

        {/* Event Switcher */}
        {events.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-gray-500">Events:</span>
            {events.map((ev) => (
              <button
                key={ev._id}
                onClick={() => { setActiveId(ev._id); setUnmetGaps([]); }}
                className={`rounded-full px-3 py-1 border font-medium ${activeId === ev._id ? "bg-red-600 text-white border-red-600" : "bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-700"}`}
              >
                {ev.title} ({ev.status})
              </button>
            ))}
          </div>
        )}

        {/* Trigger New Event Form */}
        {showTrigger && (
          <form onSubmit={handleTriggerEvent} className="rounded-xl bg-white dark:bg-gray-900 border border-red-200 dark:border-red-900 p-4 space-y-4">
            <h2 className="font-semibold text-sm">Trigger Disaster Mode</h2>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-sm">
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">Incident Title</label>
                <input required value={evForm.title} onChange={(e) => setEvForm({ ...evForm, title: e.target.value })} placeholder="e.g., Bus accident near Kochi" className="w-full rounded-lg border px-3 py-2 dark:bg-gray-800 dark:border-gray-700" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">Event Type</label>
                <select value={evForm.type} onChange={(e) => setEvForm({ ...evForm, type: e.target.value })} className="w-full rounded-lg border px-2 py-2 dark:bg-gray-800 dark:border-gray-700">
                  <option value="accident">Accident</option>
                  <option value="flood">Flood</option>
                  <option value="outbreak">Outbreak</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">Search Radius (km)</label>
                <input type="number" min="1" max="300" value={evForm.radius_km} onChange={(e) => setEvForm({ ...evForm, radius_km: e.target.value })} placeholder="50" className="w-full rounded-lg border px-3 py-2 dark:bg-gray-800 dark:border-gray-700" />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-sm items-end">
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">Incident Location (paste Google Maps link)</label>
                <input
                  value={evMapLink}
                  onChange={(e) => applyMapLink(e.target.value, setEvMapLink, setEvForm)}
                  placeholder="https://www.google.com/maps/@9.9816,76.2999,14z"
                  className="w-full rounded-lg border px-3 py-2 dark:bg-gray-800 dark:border-gray-700"
                />
              </div>
              <button
                type="button"
                onClick={() => useCurrentLocation(setEvMapLink, setEvForm)}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-gray-300 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 px-3 py-2 text-xs font-semibold"
              >
                <MapPin className="w-4 h-4 text-red-500" /> Use My Location
              </button>
              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">Estimated Injured</label>
                <input type="number" min="0" value={evForm.estimated_injured} onChange={(e) => setEvForm({ ...evForm, estimated_injured: e.target.value })} placeholder="40" className="w-full rounded-lg border px-3 py-2 dark:bg-gray-800 dark:border-gray-700" />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-xs text-gray-500">
                Detected coordinates: <strong>{evForm.lat}, {evForm.lng}</strong>
                {evMapLink && !parseLocationLink(evMapLink) ? " (note: shortened maps.app.goo.gl links need the full URL)" : ""}
              </span>
              <button type="submit" disabled={busy} className="rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold px-4 py-2 text-sm disabled:opacity-50">
                Activate Disaster Mode
              </button>
            </div>
          </form>
        )}

        {event && (
          <>
            {/* Close-out report */}
            {event.status === "closed" && event.close_out_report && (
              <div className="rounded-xl border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1 text-sm">
                  <div className="font-semibold text-emerald-900 dark:text-emerald-200">SBTC Close-Out Report</div>
                  <div className="text-emerald-800 dark:text-emerald-300">
                    Moved <strong>{event.close_out_report.total_moved}/{event.close_out_report.total_requested}</strong> units ({event.close_out_report.fulfillment_pct}%) · Wave donations:{" "}
                    <strong>
                      {event.close_out_report.wave_donations || 0}
                      {Object.keys(event.close_out_report.wave_donations_by_group || {}).length
                        ? ` (${Object.entries(event.close_out_report.wave_donations_by_group).map(([bt, n]) => `${n} ${bt}`).join(", ")})`
                        : ""}
                    </strong>{" "}· Avg time:{" "}
                    <strong>{event.close_out_report.avg_request_to_delivery_min ?? "N/A"} min</strong> · Gaps:{" "}
                    <strong>{(event.close_out_report.unmet_gaps || []).map((g) => `${g.units} ${g.blood_type} ${g.component}`).join(", ") || "None"}</strong>
                  </div>
                </div>
                <button
                  onClick={() => downloadReportCsv(event.close_out_report)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold px-3 py-2"
                >
                  <Download className="w-4 h-4" /> Download CSV
                </button>
              </div>
            )}

            {/* KPI Row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4">
                <div className="flex items-center gap-2 text-xs text-gray-500"><Activity className="w-4 h-4 text-red-500" /> Demand Remaining</div>
                <div className="text-2xl font-bold mt-1">{remainingDemand} units</div>
                <div className="text-xs text-gray-500">{totalDemand} requested · {requests.length} batch(es)</div>
              </div>
              <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4">
                <div className="flex items-center gap-2 text-xs text-gray-500"><MapPin className="w-4 h-4 text-emerald-500" /> Usable Supply</div>
                <div className="text-2xl font-bold mt-1">{totalUsable} units</div>
                <div className="text-xs text-gray-500">{banks.length} bank(s) in {event.radius_km} km</div>
              </div>
              <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4">
                <div className="flex items-center gap-2 text-xs text-gray-500"><Truck className="w-4 h-4 text-blue-500" /> In Transit / Delivered</div>
                <div className="text-2xl font-bold mt-1">{inTransit} / {delivered}</div>
                <div className="text-xs text-gray-500">{allocations.length} allocation(s)</div>
              </div>
              <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4">
                <div className="flex items-center gap-2 text-xs text-gray-500"><Users className="w-4 h-4 text-amber-500" /> Shortages / Wave Donations</div>
                <div className="text-2xl font-bold mt-1 text-red-600">{shortages.length} group(s)</div>
                <div className="text-xs text-gray-500">
                  {donorWaves.length} wave(s){waveDonationsTotal > 0 ? ` · +${waveDonationsTotal} donated (${Object.entries(waveDonationsByGroup).map(([bt, n]) => `${n} ${bt}`).join(", ")})` : ""}
                </div>
              </div>
            </div>

            {/* Map + Triage Queue */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="lg:col-span-2">
                <DisasterMap event={event} banks={banks} requests={requests} allocations={allocations} />
              </div>

              <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4 space-y-3 max-h-[360px] overflow-y-auto">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold text-sm">Triage Queue</h2>
                  {event.status === "active" && (
                    <button
                      onClick={handleSuggest}
                      disabled={busy || requests.length === 0}
                      className="inline-flex items-center gap-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold px-2.5 py-1 disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5" /> Suggest Allocation
                    </button>
                  )}
                </div>
                {requests.length === 0 && <p className="text-xs text-gray-500">No hospital batches logged yet.</p>}
                {requests.map((r) => (
                  <div key={r._id} className="rounded-lg border border-gray-200 dark:border-gray-800 p-3 space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-sm">{r.hospital_name}</span>
                      <span className="rounded bg-red-100 text-red-700 font-semibold px-2 py-0.5">Score {r.priority_score}</span>
                    </div>
                    <div className="text-gray-600 dark:text-gray-300">
                      {(r.items || []).map((i) => {
                        const waveCredit = waveDonationsByGroup[i.blood_type] || 0;
                        const shortAfterDlvd = Math.max(0, i.units_requested - i.units_delivered);
                        const covered = Math.min(waveCredit, shortAfterDlvd);
                        const left = shortAfterDlvd - covered;
                        return covered > 0
                          ? `${i.units_requested} ${i.blood_type} ${i.component.toUpperCase()} (${i.units_delivered} dlvd, ${covered} wave donated, ${left} left)`
                          : `${i.units_requested} ${i.blood_type} ${i.component.toUpperCase()} (${i.units_delivered}/${i.units_requested} dlvd)`;
                      }).join(" · ")}
                    </div>
                    <div className="flex justify-between text-gray-500">
                      <span>{r.urgency} · {r.patient_count} pts</span>
                      <span className="uppercase">{r.status}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Unmet Gaps Alert */}
            {unmetGaps.length > 0 && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 p-3 text-sm text-amber-900 dark:text-amber-200">
                <strong>Unmet gaps after protecting safety floors:</strong>{" "}
                {unmetGaps.map((g, i) => {
                  const rem = g.units_remaining ?? g.units_short;
                  const covered = g.covered_by_wave ? ` (${g.covered_by_wave} donated via wave, pending screening)` : "";
                  return `${i ? " · " : ""}${rem} ${g.blood_type} ${g.component.toUpperCase()} (${g.hospital_name})${covered}`;
                })}
              </div>
            )}

            {/* Allocations & Movement */}
            <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4 space-y-3 overflow-x-auto">
              <h2 className="font-semibold text-sm">Allocations & Live Movement</h2>
              {allocations.length === 0 ? (
                <p className="text-xs text-gray-500">No allocations yet. Log a batch demand and click &ldquo;Suggest Allocation&rdquo;.</p>
              ) : (
                <table className="w-full text-xs">
                  <thead className="text-gray-500 uppercase border-b dark:border-gray-800">
                    <tr>
                      <th className="py-2 text-left">Route</th>
                      <th className="py-2 text-left">Units</th>
                      <th className="py-2 text-left">Status</th>
                      <th className="py-2 text-left">Bag Numbers</th>
                      <th className="py-2 text-left">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y dark:divide-gray-800">
                    {allocations.map((a) => (
                      <tr key={a._id}>
                        <td className="py-2 pr-3 font-medium">{a.from_bank_name} → {a.to_hospital_name} ({a.distance_km} km)</td>
                        <td className="py-2 pr-3">{a.units} {a.blood_type} {a.component.toUpperCase()}</td>
                        <td className="py-2 pr-3 uppercase font-semibold">{a.status}</td>
                        <td className="py-2 pr-3">
                          {a.status === "approved" ? (
                            <input
                              value={bagInputs[a._id] || ""}
                              onChange={(e) => setBagInputs({ ...bagInputs, [a._id]: e.target.value })}
                              placeholder="KL-EKM-1041, ..."
                              className="rounded border px-2 py-1 w-36 dark:bg-gray-800 dark:border-gray-700"
                            />
                          ) : (
                            a.bag_numbers?.join(", ") || "—"
                          )}
                        </td>
                        <td className="py-2 flex flex-wrap gap-1.5">
                          {a.status === "suggested" && (
                            <button disabled={busy} onClick={() => handleAllocAction(a._id, "approve")} className="rounded bg-amber-600 text-white px-2 py-1 font-semibold">Approve</button>
                          )}
                          {a.status === "approved" && (
                            <button disabled={busy} onClick={() => handleAllocAction(a._id, "dispatch")} className="rounded bg-blue-600 text-white px-2 py-1 font-semibold">Dispatch</button>
                          )}
                          {a.status === "dispatched" && (
                            <button disabled={busy} onClick={() => handleAllocAction(a._id, "deliver")} className="rounded bg-emerald-600 text-white px-2 py-1 font-semibold">Confirm Delivered</button>
                          )}
                          {["suggested", "approved", "dispatched"].includes(a.status) && (
                            <button disabled={busy} onClick={() => handleAllocAction(a._id, "cancel")} className="rounded border px-2 py-1">Cancel</button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Batch Demand Form + Donor Waves */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {event.status === "active" && (
                <form onSubmit={handleSubmitDemand} className="lg:col-span-2 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4 space-y-3">
                  <h2 className="font-semibold text-sm">Log Hospital Batch Demand</h2>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-2 text-xs">
                    <div className="md:col-span-2">
                      <label className="block font-medium text-gray-600 dark:text-gray-300 mb-1">Hospital Name</label>
                      <input required value={reqForm.hospital_name} onChange={(e) => setReqForm({ ...reqForm, hospital_name: e.target.value })} placeholder="e.g., Hospital A (Ernakulam)" className="w-full rounded border px-2.5 py-1.5 dark:bg-gray-800 dark:border-gray-700" />
                    </div>
                    <div>
                      <label className="block font-medium text-gray-600 dark:text-gray-300 mb-1">Urgency</label>
                      <select value={reqForm.urgency} onChange={(e) => setReqForm({ ...reqForm, urgency: e.target.value })} className="w-full rounded border px-2 py-1.5 dark:bg-gray-800 dark:border-gray-700">
                        <option value="now">Immediate (Now)</option>
                        <option value="within_1h">Within 1 hour</option>
                        <option value="within_6h">Within 6 hours</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-gray-600 dark:text-gray-300 mb-1">Patients in Batch</label>
                      <input type="number" min="1" value={reqForm.patient_count} onChange={(e) => setReqForm({ ...reqForm, patient_count: e.target.value })} className="w-full rounded border px-2 py-1.5 dark:bg-gray-800 dark:border-gray-700" />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs items-end">
                    <div className="md:col-span-2">
                      <label className="block font-medium text-gray-600 dark:text-gray-300 mb-1">Hospital Location (paste Google Maps link)</label>
                      <input
                        value={reqMapLink}
                        onChange={(e) => applyMapLink(e.target.value, setReqMapLink, setReqForm)}
                        placeholder="https://www.google.com/maps/@9.99,76.30,15z"
                        className="w-full rounded border px-2.5 py-1.5 dark:bg-gray-800 dark:border-gray-700"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => useCurrentLocation(setReqMapLink, setReqForm)}
                      className="inline-flex items-center justify-center gap-1 rounded border border-gray-300 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 px-2.5 py-1.5 font-semibold"
                    >
                      <MapPin className="w-3.5 h-3.5 text-blue-500" /> Use My Location
                    </button>
                  </div>
                  <div className="text-[11px] text-gray-500">Detected hospital coordinates: <strong>{reqForm.lat}, {reqForm.lng}</strong></div>
                  <div className="space-y-2 pt-1">
                    <div className="text-xs font-medium text-gray-600 dark:text-gray-300">Blood Units Needed</div>
                    {reqItems.map((item, idx) => (
                      <div key={idx} className="flex flex-wrap items-center gap-2 text-xs">
                        <select value={item.blood_type} onChange={(e) => setReqItems(reqItems.map((x, i) => i === idx ? { ...x, blood_type: e.target.value } : x))} className="rounded border px-2 py-1 dark:bg-gray-800 dark:border-gray-700">
                          {BLOOD_TYPES.map((bt) => <option key={bt}>{bt}</option>)}
                        </select>
                        <select value={item.component} onChange={(e) => setReqItems(reqItems.map((x, i) => i === idx ? { ...x, component: e.target.value } : x))} className="rounded border px-2 py-1 dark:bg-gray-800 dark:border-gray-700">
                          {COMPONENTS.map((c) => <option key={c} value={c}>{c.toUpperCase()}</option>)}
                        </select>
                        <input type="number" min="1" value={item.units_requested} onChange={(e) => setReqItems(reqItems.map((x, i) => i === idx ? { ...x, units_requested: Number(e.target.value) } : x))} className="w-20 rounded border px-2 py-1 dark:bg-gray-800 dark:border-gray-700" />
                        {reqItems.length > 1 && (
                          <button type="button" onClick={() => setReqItems(reqItems.filter((_, i) => i !== idx))} className="text-red-600 p-1"><Trash2 className="w-3.5 h-3.5" /></button>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => setReqItems([...reqItems, { blood_type: "O+", component: "rbc", units_requested: 2 }])} className="inline-flex items-center gap-1 rounded border px-2.5 py-1 text-xs">
                      <Plus className="w-3.5 h-3.5" /> Add Item
                    </button>
                    <button type="submit" disabled={busy} className="rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold px-4 py-1.5 text-xs disabled:opacity-50">
                      Submit Batch Demand
                    </button>
                  </div>
                </form>
              )}

              <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4 space-y-3">
                <h2 className="font-semibold text-sm">Donor Call Waves</h2>
                {donorWaves.length === 0 ? (
                  <p className="text-xs text-gray-500">No critical shortage waves yet.</p>
                ) : (
                  donorWaves.map((w) => (
                    <div key={w._id} className="rounded-lg border border-amber-200 dark:border-amber-900 p-3 text-xs space-y-1.5">
                      <div className="font-semibold">{w.blood_type} wave · {w.blood_bank_name}</div>
                      <div className="text-gray-500">Radius: {w.radius_km} km · Status: <span className="uppercase">{w.status}</span>{w.status === "sent" ? ` (${w.notified_count} notified)` : ""}</div>
                      {w.status === "sent" && (w.donors || []).length > 0 ? (
                        <div className="text-emerald-700 dark:text-emerald-300 font-medium">
                          {w.donors.map((d) => `${d.name} (${d.status.replace("_", " ")})`).join(" · ")}
                        </div>
                      ) : w.status === "sent" && w.notified_donor_names?.length > 0 && (
                        <div className="text-emerald-700 dark:text-emerald-300 font-medium">
                          Sent to: {w.notified_donor_names.join(", ")}
                        </div>
                      )}
                      {w.status === "suggested" && (
                        <button disabled={busy} onClick={() => handleApproveWave(w._id)} className="rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold px-2.5 py-1">
                          Approve & Notify
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Supply Table */}
            <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 overflow-x-auto">
              <div className="px-4 py-3 border-b border-gray-200 dark:border-gray-800 font-semibold text-sm">
                Nearby Blood Bank Supply (Within {event.radius_km} km · Safety Floor Protected)
              </div>
              {banks.length === 0 ? (
                <p className="p-4 text-xs text-gray-500">No registered blood banks found within {event.radius_km} km of ({event.center.lat}, {event.center.lng}).</p>
              ) : (
                <table className="w-full text-xs">
                  <thead className="bg-gray-50 dark:bg-gray-800 text-gray-500 uppercase">
                    <tr>
                      <th className="px-4 py-2 text-left">Bank</th>
                      <th className="px-4 py-2 text-left">Distance</th>
                      <th className="px-4 py-2 text-left">Stock (Total / Usable / Floor)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y dark:divide-gray-800">
                    {banks.map((b) => (
                      <tr key={b._id}>
                        <td className="px-4 py-2.5 font-medium">{b.name}</td>
                        <td className="px-4 py-2.5">{b.distance_km} km</td>
                        <td className="px-4 py-2.5">
                          {(b.summary || []).length
                            ? b.summary.map((s) => `${s.blood_type}: ${s.total}/${s.usable}/${s.floor}`).join(" · ")
                            : "No unexpired inventory"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </>
        )}
      </div>
    </main>
  );
}
