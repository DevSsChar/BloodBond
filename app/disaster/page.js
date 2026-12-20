"use client";

import { useCallback, useEffect, useState } from "react";
import { KeyRound, Lock, MailCheck, ShieldAlert } from "lucide-react";
import DisasterConsole from "@/components/disaster/DisasterConsole";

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

  return <DisasterConsole session={status} onLogout={handleLogout} />;
}
