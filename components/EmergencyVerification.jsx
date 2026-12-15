"use client";
import { CheckCircle, FileText, Loader, Send } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { normalizeIndianMobile } from "@/lib/validators";

const MAX_UPLOAD_BYTES = 950 * 1024;

const FIELDS = [
  ["doctor_name", "Doctor name"],
  ["doctor_reg_no", "Doctor registration no."],
  ["doctor_phone", "Doctor phone"],
  ["hospital_name", "Hospital name"],
  ["hospital_phone", "Hospital phone"],
  ["slip_date", "Slip date (YYYY-MM-DD)"]
];

// Resize + re-encode in the browser so the upload stays small and EXIF is dropped.
async function compressImage(file) {
  const bitmap = await createImageBitmap(file);
  let scale = Math.min(1, 2200 / Math.max(bitmap.width, bitmap.height));
  for (let attempt = 0; attempt < 8; attempt++) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
    if (blob && blob.size <= MAX_UPLOAD_BYTES) return blob;
    scale *= 0.85;
  }
  throw new Error("Image is too large. Try a smaller photo.");
}

/**
 * Phone verification (Telegram) + doctor slip upload/OCR/review for anonymous emergency requests.
 * Reports the data needed to submit via onChange(null | { verificationId, verificationSecret, slipId, slipData }).
 */
export default function EmergencyVerification({ onChange, mobile }) {
  const [phase, setPhase] = useState("idle"); // idle | waiting | verified | uploading | review
  const [session, setSession] = useState(null); // { verificationId, secret, deepLink }
  const [maskedMobile, setMaskedMobile] = useState("");
  const [slipId, setSlipId] = useState("");
  const [slipData, setSlipData] = useState(null);
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0); // seconds left after a number mismatch
  const pollRef = useRef(null);
  const mobileValid = Boolean(normalizeIndianMobile(mobile));

  const stopPolling = () => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = null;
  };
  useEffect(() => stopPolling, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  // The verified number must be the one typed on the form: changing it starts over.
  const lastMobile = useRef(mobile);
  useEffect(() => {
    if (lastMobile.current === mobile) return;
    lastMobile.current = mobile;
    stopPolling();
    setPhase("idle");
    setSession(null);
    setSlipId("");
    setSlipData(null);
    setConfirmed(false);
    setMessage("");
  }, [mobile]);

  const report = useCallback(() => {
    if (phase === "review" && confirmed && slipId && slipData && session) {
      onChange({ verificationId: session.verificationId, verificationSecret: session.secret, slipId, slipData });
    } else {
      onChange(null);
    }
  }, [phase, confirmed, slipId, slipData, session, onChange]);
  useEffect(() => { report(); }, [report]);

  const startVerification = async () => {
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch("/api/emergency/verify/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mobile })
      });
      const data = await res.json();
      if (res.status === 429 && data.retryAfterSeconds) setCooldown(data.retryAfterSeconds);
      if (!res.ok) throw new Error(data.error || "Could not start verification");
      setSession({ verificationId: data.verificationId, secret: data.secret, deepLink: data.deepLink });
      setPhase("waiting");
      window.open(data.deepLink, "_blank", "noopener");
      stopPolling();
      pollRef.current = setInterval(async () => {
        try {
          const r = await fetch(`/api/emergency/verify/status?id=${data.verificationId}&secret=${data.secret}`);
          const s = await r.json();
          if (s.status === "verified") {
            stopPolling();
            setMaskedMobile(s.maskedMobile || "");
            setPhase("verified");
          } else if (s.status === "mismatch") {
            stopPolling();
            setPhase("idle");
            setSession(null);
            setCooldown(s.retryAfterSeconds || 120);
            setMessage("The number you shared on Telegram does not match the number you entered. Please try again after the wait.");
          } else if (s.status === "expired" || s.status === "consumed") {
            stopPolling();
            setPhase("idle");
            setSession(null);
            setMessage("Verification expired. Please try again.");
          }
        } catch { /* keep polling */ }
      }, 2000);
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !session) return;
    setBusy(true);
    setMessage("");
    setConfirmed(false);
    try {
      const blob = await compressImage(file);
      const form = new FormData();
      form.append("slip", blob, "slip.jpg");
      form.append("verificationId", session.verificationId);
      form.append("secret", session.secret);
      setPhase("uploading");
      const res = await fetch("/api/emergency/slip", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not read the slip");
      setSlipId(data.slipId);
      setSlipData(data.extracted);
      setPhase("review");
    } catch (err) {
      setPhase("verified");
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  const setField = (key, value, type) => {
    setConfirmed(false);
    setSlipData((prev) => ({
      ...prev,
      [key]: value === "" ? null : type === "number" ? Number(value) : value
    }));
  };

  return (
    <section className="rounded-lg border border-red-200 p-4 space-y-4">
      <h3 className="font-semibold">Verify your request</h3>

      {phase === "idle" && (
        <div className="space-y-2">
          <p className="text-sm">Step 1: enter your mobile number above, then confirm it through our Telegram bot. Share the same number there.</p>
          <button type="button" onClick={startVerification} disabled={busy || !mobileValid || cooldown > 0}
            className="inline-flex items-center gap-2 rounded bg-blue-600 px-4 py-2 text-white disabled:opacity-50">
            {busy ? <Loader className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {cooldown > 0
              ? `Try again in ${Math.floor(cooldown / 60)}:${String(cooldown % 60).padStart(2, "0")}`
              : "Verify with Telegram"}
          </button>
          {!mobileValid && <p className="text-xs text-gray-500">Enter a valid 10-digit mobile number to continue.</p>}
        </div>
      )}

      {phase === "waiting" && (
        <div className="space-y-2 text-sm">
          <p className="flex items-center gap-2"><Loader className="h-4 w-4 animate-spin" /> Waiting for you to share your number in Telegram...</p>
          <a href={session?.deepLink} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">Open Telegram again</a>
        </div>
      )}

      {phase !== "idle" && phase !== "waiting" && (
        <p className="flex items-center gap-2 text-sm text-green-700">
          <CheckCircle className="h-4 w-4" /> Phone verified {maskedMobile && `(${maskedMobile})`}
        </p>
      )}

      {(phase === "verified" || phase === "uploading") && (
        <div className="space-y-2">
          <p className="text-sm">Step 2: upload a clear photo of the doctor&apos;s slip that asks for blood. We only read the doctor and hospital details from it.</p>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded bg-gray-800 px-4 py-2 text-white">
            {phase === "uploading" ? <Loader className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
            {phase === "uploading" ? "Reading slip..." : "Upload slip photo"}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleFile} disabled={busy} />
          </label>
        </div>
      )}

      {phase === "review" && slipData && (
        <div className="space-y-3">
          <p className="text-sm">Step 3: check the doctor and hospital details we read from the slip. Fix anything that is wrong. At least the doctor name and one phone number are needed.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {FIELDS.map(([key, label, type]) => (
              <label key={key} className="text-sm">
                {label}
                <input
                  type={type === "number" ? "number" : "text"}
                  value={slipData[key] ?? ""}
                  onChange={(e) => setField(key, e.target.value, type)}
                  className="mt-1 w-full rounded border px-2 py-1"
                />
              </label>
            ))}
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-1" />
            I confirm these details match the doctor&apos;s slip. The blood bank will call the doctor or hospital to verify.
          </label>
          <label className="inline-block cursor-pointer text-sm text-blue-600 underline">
            Upload a different photo
            <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleFile} disabled={busy} />
          </label>
        </div>
      )}

      {message && <p className="text-sm text-red-600">{message}</p>}
    </section>
  );
}
