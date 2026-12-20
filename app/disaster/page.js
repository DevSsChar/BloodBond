"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  CheckCircle2,
  KeyRound,
  Lock,
  LogOut,
  MailCheck,
  MapPin,
  ShieldAlert,
  Truck,
  Users
} from "lucide-react";

const TEMPLATE_BANKS = [
  { name: "Ernakulam General", dist: "4 km", oPos: "9 (5 usable)", oNeg: "3 (1 usable)", ffp: "6 (4 usable)", status: "amber" },
  { name: "Aluva Regional", dist: "18 km", oPos: "10 (6 usable)", oNeg: "4 (2 usable)", ffp: "8 (6 usable)", status: "green" },
  { name: "Kottayam Medical", dist: "46 km", oPos: "14 (10 usable)", oNeg: "2 (0 usable — floor)", ffp: "5 (3 usable)", status: "red" }
];

const TEMPLATE_REQUESTS = [
  { id: "REQ-1", hospital: "Hospital A (Ernakulam)", items: "8 O+ RBC · 4 O− RBC · 6 FFP", urgency: "within 1 hr", score: 138, gap: "1 O−" },
  { id: "REQ-2", hospital: "Hospital B (Aluva)", items: "4 O+ RBC", urgency: "within 6 hr", score: 42, gap: "None" }
];

export default function DisasterPage() {
  const [status, setStatus] = useState({ loading: true, enabled: false, authorized: false });
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [authKey, setAuthKey] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  const loadSession = useCallback(async () => {
    try {
      const res = await fetch("/api/disaster/beta/session", { cache: "no-store" });
      const data = await res.json();
      setStatus({ loading: false, ...data });
    } catch {
      setStatus({ loading: false, enabled: false, authorized: false });
      setError("Failed to check Disaster Command session.");
    }
  }, []);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  const handleRequestOtp = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setInfo("");
    try {
      const res = await fetch("/api/disaster/beta/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, email })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not send OTP.");
      setOtpSent(true);
      setInfo(data.message || "OTP sent. Check your inbox.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setInfo("");
    try {
      const res = await fetch("/api/disaster/beta/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, email, otp, authKey })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Verification failed.");
      setOtp("");
      setAuthKey("");
      await loadSession();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/disaster/beta/logout", { method: "POST" });
    setOtpSent(false);
    setInfo("");
    setError("");
    await loadSession();
  };

  if (status.loading) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6">
        <p className="text-sm text-gray-500">Checking Disaster Command beta access…</p>
      </main>
    );
  }

  if (!status.enabled) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl border border-amber-300 bg-amber-50 p-6 text-amber-900">
          <div className="flex items-center gap-2 font-semibold mb-2">
            <ShieldAlert className="w-5 h-5" />
            <span>Disaster Command Beta Disabled</span>
          </div>
          <p className="text-sm">
            Set <code>FEATURE_DISASTER_COMMAND=true</code> and <code>DISASTER_BETA_AUTH_KEY</code> in{" "}
            <code>.env.local</code>, then restart the server.
          </p>
        </div>
      </main>
    );
  }

  if (!status.authorized) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6 bg-gray-50 dark:bg-gray-950">
        <div className="max-w-md w-full rounded-2xl border border-red-200 dark:border-red-900 bg-white dark:bg-gray-900 shadow-lg p-6 space-y-5">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-red-100 text-red-700 px-3 py-1 text-xs font-semibold">
              <Lock className="w-3.5 h-3.5" />
              BETA CENTRAL CONTROL · 3-CHECK GATE
            </div>
            <h1 className="text-xl font-bold text-gray-900 dark:text-white pt-1">
              Disaster Command Access
            </h1>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              All 3 checks must pass: whitelisted identity, email OTP, and dedicated auth key.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="rounded-lg border border-gray-200 dark:border-gray-800 p-2 text-center">
              <div className="font-semibold">1. Identity</div>
              <div className="text-gray-500">Username + email</div>
            </div>
            <div className={`rounded-lg border p-2 text-center ${otpSent ? "border-green-400 bg-green-50 text-green-800" : "border-gray-200 dark:border-gray-800"}`}>
              <div className="font-semibold">2. Email OTP</div>
              <div className="text-gray-500">{status.mailerConfigured ? (otpSent ? "Sent" : "SMTP ready") : "SMTP unset"}</div>
            </div>
            <div className="rounded-lg border border-gray-200 dark:border-gray-800 p-2 text-center">
              <div className="font-semibold">3. Auth Key</div>
              <div className="text-gray-500">{status.authKeyConfigured ? "Key active" : "Key unset"}</div>
            </div>
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}
          {info && (
            <div className="rounded-lg border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-700 flex items-center gap-2">
              <MailCheck className="w-4 h-4 shrink-0" />
              <span>{info}</span>
            </div>
          )}

          <form onSubmit={handleRequestOtp} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                Central Control Username
              </label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="username"
                className="w-full rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                Whitelisted Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="email"
                className="w-full rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg border border-red-600 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950 font-medium py-2 text-sm disabled:opacity-50"
            >
              {busy ? "Sending…" : otpSent ? "Resend Email OTP" : "Send Email OTP (Checks 1 & 2)"}
            </button>
          </form>

          <form onSubmit={handleVerify} className="space-y-3 pt-3 border-t border-gray-200 dark:border-gray-800">
            <div>
              <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                6-Digit Email OTP
              </label>
              <input
                type="text"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                placeholder="123456"
                className="w-full rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm tracking-widest"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1 flex items-center gap-1">
                <KeyRound className="w-3.5 h-3.5" />
                Dedicated Auth Key
              </label>
              <input
                type="password"
                required
                value={authKey}
                onChange={(e) => setAuthKey(e.target.value)}
                placeholder="Enter beta central control auth key"
                className="w-full rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold py-2.5 text-sm disabled:opacity-50"
            >
              {busy ? "Verifying all 3 checks…" : "Verify All 3 Checks & Enter Dashboard"}
            </button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-gray-50 dark:bg-gray-950 p-4 md:p-6 space-y-6">
      {/* Active Disaster Mode Banner (Template) */}
      <div className="rounded-xl bg-red-600 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <ShieldAlert className="w-5 h-5 shrink-0" />
          <span>TEMPLATE PREVIEW · Disaster Mode: Bus Accident near Kochi (40 injured · 50 km radius)</span>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1 bg-white/15 rounded-full px-2.5 py-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {status.username} · {status.email}
          </span>
          <button
            onClick={handleLogout}
            className="inline-flex items-center gap-1 bg-white text-red-700 hover:bg-red-50 font-semibold rounded-lg px-2.5 py-1"
          >
            <LogOut className="w-3.5 h-3.5" />
            Lock
          </button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto space-y-6">
        <p className="text-xs text-gray-500">
          Phase 1 template using static Kochi example data. Live MongoDB models, Leaflet/OpenStreetMap map, SSE updates, and dispatch tracking come in Phases 2–4 after you verify this beta access flow.
        </p>

        {/* Top KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4">
            <div className="flex items-center gap-2 text-xs text-gray-500"><Activity className="w-4 h-4 text-red-500" /> Demand</div>
            <div className="text-2xl font-bold mt-1">22 units</div>
            <div className="text-xs text-gray-500">2 hospital batches</div>
          </div>
          <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4">
            <div className="flex items-center gap-2 text-xs text-gray-500"><MapPin className="w-4 h-4 text-emerald-500" /> Usable Supply</div>
            <div className="text-2xl font-bold mt-1">37 units</div>
            <div className="text-xs text-gray-500">3 banks (above floor)</div>
          </div>
          <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4">
            <div className="flex items-center gap-2 text-xs text-gray-500"><Truck className="w-4 h-4 text-blue-500" /> In Transit</div>
            <div className="text-2xl font-bold mt-1">0 units</div>
            <div className="text-xs text-gray-500">Phase 2 live dispatch</div>
          </div>
          <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4">
            <div className="flex items-center gap-2 text-xs text-gray-500"><Users className="w-4 h-4 text-amber-500" /> Unmet Gap</div>
            <div className="text-2xl font-bold mt-1 text-red-600">1 O−</div>
            <div className="text-xs text-gray-500">Donor wave suggested</div>
          </div>
        </div>

        {/* Map Placeholder + Triage Queue */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 rounded-xl bg-white dark:bg-gray-900 border border-dashed border-gray-300 dark:border-gray-700 p-6 flex flex-col items-center justify-center min-h-[280px] text-center space-y-2">
            <MapPin className="w-8 h-8 text-red-500" />
            <h2 className="font-semibold text-gray-900 dark:text-white">Leaflet + OpenStreetMap Live Map (Phase 3)</h2>
            <p className="text-sm text-gray-500 max-w-md">
              Will render the 50 km Kochi radius ring, color-coded bank stock markers, hospital demand pins, and live bag-number transit lines.
            </p>
          </div>

          <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4 space-y-3">
            <h2 className="font-semibold text-sm">Triage Queue (Sorted by Score)</h2>
            {TEMPLATE_REQUESTS.map((r) => (
              <div key={r.id} className="rounded-lg border border-gray-200 dark:border-gray-800 p-3 space-y-1 text-sm">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{r.hospital}</span>
                  <span className="rounded bg-red-100 text-red-700 text-xs font-semibold px-2 py-0.5">Score {r.score}</span>
                </div>
                <div className="text-gray-600 dark:text-gray-300">{r.items}</div>
                <div className="flex justify-between text-xs text-gray-500">
                  <span>Urgency: {r.urgency}</span>
                  <span>Gap: {r.gap}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Supply Table */}
        <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 overflow-x-auto">
          <div className="px-4 py-3 border-b border-gray-200 dark:border-gray-800 font-semibold text-sm">
            Nearby Blood Bank Supply (Within 50 km · Safety Floor Protected)
          </div>
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-gray-800 text-xs text-gray-500 uppercase">
              <tr>
                <th className="px-4 py-2 text-left">Bank</th>
                <th className="px-4 py-2 text-left">Distance</th>
                <th className="px-4 py-2 text-left">O+ RBC</th>
                <th className="px-4 py-2 text-left">O− RBC</th>
                <th className="px-4 py-2 text-left">FFP</th>
                <th className="px-4 py-2 text-left">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {TEMPLATE_BANKS.map((b) => (
                <tr key={b.name}>
                  <td className="px-4 py-2.5 font-medium">{b.name}</td>
                  <td className="px-4 py-2.5">{b.dist}</td>
                  <td className="px-4 py-2.5">{b.oPos}</td>
                  <td className="px-4 py-2.5">{b.oNeg}</td>
                  <td className="px-4 py-2.5">{b.ffp}</td>
                  <td className="px-4 py-2.5 capitalize">{b.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
