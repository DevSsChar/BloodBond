"use client";
import ProtectedRoute from "@/components/ProtectedRoute";
import { useToast } from "@/context/ToastContext";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle,
  Clock,
  Droplet,
  RefreshCw,
  Send,
  Users
} from "lucide-react";

const STATUS_BADGE = {
  pending: "bg-yellow-100 text-yellow-800 border-yellow-200",
  accepted: "bg-blue-100 text-blue-800 border-blue-200",
  standby: "bg-amber-100 text-amber-800 border-amber-200",
  fulfilled: "bg-green-100 text-green-800 border-green-200",
  completed: "bg-green-100 text-green-800 border-green-200",
  rejected: "bg-red-100 text-red-800 border-red-200",
  expired: "bg-gray-100 text-gray-700 border-gray-200"
};

export default function PlateletTrackerPage() {
  const { success, error } = useToast();
  const [role, setRole] = useState(null);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [chargeById, setChargeById] = useState({});
  const [radiusById, setRadiusById] = useState({});

  const load = async (quiet = false) => {
    if (quiet) setRefreshing(true);
    try {
      const res = await fetch("/api/platelets/status");
      const data = await res.json();
      if (!res.ok) {
        error(data.error || "Failed to load platelet requests");
        return;
      }
      setRole(data.role);
      setRequests(data.requests || []);
    } catch {
      error("Failed to load platelet requests");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const alertWave = async (reqItem) => {
    setBusyId(reqItem._id);
    const rawRadius = radiusById[reqItem._id];
    const radiusKm = rawRadius !== undefined && rawRadius !== "" ? Number(rawRadius) : reqItem.matched_centre?.apheresis_donor_radius_km || 15;
    try {
      const res = await fetch("/api/platelets/alert-wave", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          hospitalRequestId: reqItem._id,
          centreId: reqItem.matched_centre?._id || null,
          radiusKm
        })
      });
      const data = await res.json();
      if (!res.ok) {
        error(data.error || "Could not alert donors");
      } else if (data.alerted_count === 0) {
        error(data.message || "Alerted 0 eligible donors.");
      } else {
        success(`Wave ${data.wave}: alerted ${data.alerted_count} eligible donor(s) within ${data.radius_km} km`);
        await load(true);
      }
    } catch {
      error("Could not alert donors");
    } finally {
      setBusyId(null);
    }
  };

  const issueUnit = async (reqItem) => {
    setBusyId(reqItem._id);
    const rawCharge = chargeById[reqItem._id];
    try {
      const res = await fetch("/api/hospital-requests/respond", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          request_id: reqItem._id,
          action: "accepted",
          message: "Issued at 20–24°C with gentle agitation",
          charge_inr: rawCharge === "" || rawCharge === undefined ? null : Number(rawCharge)
        })
      });
      const data = await res.json();
      if (!res.ok) {
        error(data.error || "Failed to issue platelet unit");
      } else {
        success("Platelet unit issued (20–24°C)");
        await load(true);
      }
    } catch {
      error("Failed to issue platelet unit");
    } finally {
      setBusyId(null);
    }
  };

  const isBank = role === "bloodbank_admin";

  return (
    <ProtectedRoute allowedRoles={["hospital", "bloodbank_admin"]}>
      <div className="min-h-screen bg-[var(--background)] py-8">
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
            <div className="flex items-center space-x-3">
              <Activity className="h-8 w-8 text-[#ef4444]" />
              <div>
                <h1 className="text-3xl font-bold text-[var(--text-primary)]">Platelet Surge Tracker</h1>
                <p className="text-sm text-[var(--text-secondary)]">
                  Track doctor-ordered RDP/SDP requests, donor alert waves, standby donors, and issued units (₹11,000 SDP cap).
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => load(true)}
                disabled={refreshing}
                className="flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--card-background)] text-[var(--text-primary)] text-sm hover:opacity-90 disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
                <span>Refresh</span>
              </button>
              <Link
                href={isBank ? "/donors" : "/hospital-requests"}
                className="px-4 py-2 rounded-lg bg-[#ef4444] text-white text-sm font-medium hover:bg-[#ef4444]/90"
              >
                {isBank ? "Open Donors" : "New Request"}
              </Link>
            </div>
          </div>

          {loading ? (
            <div className="text-center py-16 text-[var(--text-secondary)]">Loading platelet requests...</div>
          ) : requests.length === 0 ? (
            <div className="text-center py-16 bg-[var(--card-background)] rounded-xl border border-[var(--border-color)]">
              <Droplet className="h-12 w-12 text-[#ef4444] mx-auto mb-3 opacity-60" />
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">No platelet requests yet</h2>
              <p className="text-sm text-[var(--text-secondary)] mt-1">
                Submit a doctor-ordered RDP or SDP request from Hospital Requests to track it here.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {requests.map((item) => {
                const steps = [
                  { label: "Doctor Confirmed", done: Boolean(item.doctor_order_confirmed) },
                  { label: "Centre Matched", done: Boolean(item.matched_centre) },
                  { label: "Wave Alerted", done: item.wave_counts.total > 0 },
                  { label: "Donor Accepted", done: item.assigned_donor_locked || item.wave_counts.accepted > 0 },
                  { label: "Issued (20–24°C)", done: item.status === "fulfilled" || Boolean(item.issued_at) }
                ];

                return (
                  <div
                    key={item._id}
                    className="bg-[var(--card-background)] rounded-xl border border-[var(--border-color)] p-6 space-y-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xl font-bold text-[#ef4444]">{item.blood_type}</span>
                          <span className="px-2 py-0.5 text-xs font-semibold rounded bg-amber-100 text-amber-800 uppercase">
                            {item.component}
                          </span>
                          <span className={`px-2 py-0.5 text-xs font-medium rounded border capitalize ${STATUS_BADGE[item.status] || STATUS_BADGE.pending}`}>
                            {item.status}
                          </span>
                          <span className="text-xs text-[var(--text-secondary)]">
                            {item.units_requested} unit(s)
                          </span>
                        </div>
                        <p className="text-xs text-[var(--text-secondary)] mt-1 font-mono">
                          ID: {item._id}
                          {item.hospital?.name ? ` · Hospital: ${item.hospital.name}` : ""}
                          {item.needed_by ? ` · Needed by: ${new Date(item.needed_by).toLocaleString()}` : ""}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {isBank && item.component === "sdp" && item.status === "pending" && (
                          <>
                            <div className="flex items-center gap-1 text-xs text-[var(--text-secondary)]">
                              <span>Radius</span>
                              <input
                                type="number"
                                min="1"
                                max="100"
                                value={radiusById[item._id] ?? item.matched_centre?.apheresis_donor_radius_km ?? 15}
                                onChange={(e) => setRadiusById({ ...radiusById, [item._id]: e.target.value })}
                                className="w-16 px-2 py-1 text-xs border border-[var(--border-color)] rounded bg-[var(--background)] text-[var(--text-primary)]"
                              />
                              <span>km</span>
                            </div>
                            <button
                              disabled={busyId === item._id}
                              onClick={() => alertWave(item)}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#ef4444] text-white text-xs font-medium hover:bg-[#ef4444]/90 disabled:opacity-50"
                            >
                              <Send className="h-3.5 w-3.5" />
                              <span>{busyId === item._id ? "Alerting..." : "Alert Next Wave (6)"}</span>
                            </button>
                          </>
                        )}
                        {isBank && item.status === "pending" && (
                          <div className="flex items-center gap-2">
                            {item.component === "sdp" && (
                              <input
                                type="number"
                                min="0"
                                max="11000"
                                placeholder="₹ charge (<=11000)"
                                value={chargeById[item._id] ?? item.matched_centre?.sdp_charge_inr ?? ""}
                                onChange={(e) => setChargeById({ ...chargeById, [item._id]: e.target.value })}
                                className="w-36 px-2 py-1 text-xs border border-[var(--border-color)] rounded bg-[var(--background)] text-[var(--text-primary)]"
                              />
                            )}
                            <button
                              disabled={busyId === item._id}
                              onClick={() => issueUnit(item)}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-600 text-white text-xs font-medium hover:bg-green-700 disabled:opacity-50"
                            >
                              <CheckCircle className="h-3.5 w-3.5" />
                              <span>Issue Unit</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Lifecycle Bar */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      {steps.map((s) => (
                        <div
                          key={s.label}
                          className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium border ${
                            s.done
                              ? "bg-green-50 border-green-200 text-green-800 dark:bg-green-900/20 dark:text-green-300"
                              : "bg-[var(--background)] border-[var(--border-color)] text-[var(--text-secondary)]"
                          }`}
                        >
                          {s.done ? <CheckCircle className="h-3.5 w-3.5 shrink-0" /> : <Clock className="h-3.5 w-3.5 shrink-0" />}
                          <span>{s.label}</span>
                        </div>
                      ))}
                    </div>

                    {/* Warnings & Details */}
                    {(item.rh_warning || item.transport_note || item.charge_inr !== null) && (
                      <div className="flex flex-wrap gap-3 text-xs">
                        {item.rh_warning && (
                          <span className="flex items-center gap-1 px-2.5 py-1 rounded bg-amber-50 border border-amber-200 text-amber-800">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            {item.rh_warning}
                          </span>
                        )}
                        {item.transport_note && (
                          <span className="px-2.5 py-1 rounded bg-blue-50 border border-blue-200 text-blue-800">
                            {item.transport_note}
                          </span>
                        )}
                        {item.charge_inr !== null && item.charge_inr !== undefined && (
                          <span className="px-2.5 py-1 rounded bg-green-50 border border-green-200 text-green-800">
                            Charge: ₹{Number(item.charge_inr).toLocaleString("en-IN")} (cap ₹11,000)
                          </span>
                        )}
                      </div>
                    )}

                    {/* Wave Summary & Alert Table */}
                    {item.component === "sdp" && (
                      <div className="border-t border-[var(--border-color)] pt-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-sm font-medium text-[var(--text-primary)]">
                            <Users className="h-4 w-4 text-[#ef4444]" />
                            <span>
                              Donor Waves
                              {item.matched_centre ? ` · ${item.matched_centre.name}` : ""}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-2 text-xs">
                            <span className="px-2 py-0.5 rounded bg-yellow-100 text-yellow-800">Pending: {item.wave_counts.pending}</span>
                            <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800">Accepted: {item.wave_counts.accepted}</span>
                            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800">Standby: {item.wave_counts.standby}</span>
                            <span className="px-2 py-0.5 rounded bg-red-100 text-red-800">Rejected: {item.wave_counts.rejected}</span>
                          </div>
                        </div>

                        {item.alerts.length === 0 ? (
                          <p className="text-xs text-[var(--text-secondary)]">
                            {isBank
                              ? `No donor alerts sent yet. Adjust Radius (km) if needed and click Alert Next Wave (6) (requires eligible apheresis-ready ${item.blood_type} donors with no whole-blood donation in the past 28 days).`
                              : "Waiting for the blood bank to alert eligible apheresis-ready donors."}
                          </p>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="w-full text-xs text-left">
                              <thead className="text-[var(--text-secondary)] border-b border-[var(--border-color)]">
                                <tr>
                                  <th className="py-1.5 pr-3">Wave</th>
                                  <th className="py-1.5 pr-3">Donor</th>
                                  <th className="py-1.5 pr-3">Blood</th>
                                  <th className="py-1.5 pr-3">Status</th>
                                  <th className="py-1.5">Standby / Responded</th>
                                </tr>
                              </thead>
                              <tbody>
                                {item.alerts.map((a) => (
                                  <tr key={a._id} className="border-b border-[var(--border-color)]/50">
                                    <td className="py-2 pr-3 font-medium">#{a.wave}</td>
                                    <td className="py-2 pr-3">
                                      {a.donor?.name || `Verified Donor (${a.donor?.blood_type})`}
                                      {a.donor?.mobile_number ? ` · ${a.donor.mobile_number}` : ""}
                                    </td>
                                    <td className="py-2 pr-3 font-semibold text-[#ef4444]">{a.donor?.blood_type}</td>
                                    <td className="py-2 pr-3">
                                      <span className={`px-2 py-0.5 rounded border capitalize ${STATUS_BADGE[a.status] || STATUS_BADGE.pending}`}>
                                        {a.status === "standby" ? "Standby (24h)" : a.status}
                                      </span>
                                    </td>
                                    <td className="py-2 text-[var(--text-secondary)]">
                                      {a.status === "standby" && a.standby_until
                                        ? `Until ${new Date(a.standby_until).toLocaleString()}`
                                        : a.responseDate
                                        ? new Date(a.responseDate).toLocaleString()
                                        : "Awaiting response"}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </ProtectedRoute>
  );
}
