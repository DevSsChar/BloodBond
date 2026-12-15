"use client";
import { CheckCircle, FileText, Loader, Mic, Send, Square } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { normalizeIndianMobile } from "@/lib/validators";

const MAX_UPLOAD_BYTES = 950 * 1024;
const MAX_RECORD_SECONDS = 60;

const FIELDS = [
  ["doctor_name", "Doctor name"],
  ["doctor_reg_no", "Doctor registration no."],
  ["doctor_phone", "Doctor phone"],
  ["hospital_name", "Hospital name"],
  ["hospital_phone", "Hospital phone"],
  ["slip_date", "Slip date (YYYY-MM-DD)"]
];
const EMPTY = Object.fromEntries(FIELDS.map(([key]) => [key, null]));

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
 * Phone verification (Telegram), slip photo upload (for the blood bank to see) and
 * doctor/hospital details entered by voice or typing, for anonymous emergency requests.
 * Reports the data needed to submit via onChange(null | { verificationId, verificationSecret, slipId, slipData }).
 */
export default function EmergencyVerification({ onChange, mobile }) {
  const [phase, setPhase] = useState("idle"); // idle | waiting | verified
  const [session, setSession] = useState(null); // { verificationId, secret, deepLink }
  const [maskedMobile, setMaskedMobile] = useState("");
  const [slipId, setSlipId] = useState("");
  const [uploading, setUploading] = useState(false);
  const [slipData, setSlipData] = useState(EMPTY);
  const [transcript, setTranscript] = useState("");
  const [rec, setRec] = useState("idle"); // idle | recording | processing
  const [secondsLeft, setSecondsLeft] = useState(MAX_RECORD_SECONDS);
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0); // seconds left after a number mismatch
  const pollRef = useRef(null);
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const tickRef = useRef(null);
  const mobileValid = Boolean(normalizeIndianMobile(mobile));

  const stopPolling = () => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = null;
  };
  const releaseMic = () => {
    if (tickRef.current) clearInterval(tickRef.current);
    tickRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };
  useEffect(() => () => {
    stopPolling();
    releaseMic();
  }, []);

  // A cooldown outlives a page reload: ask the server whether this visitor is still locked out.
  useEffect(() => {
    fetch("/api/emergency/verify/cooldown")
      .then((r) => r.json())
      .then((d) => d.retryAfterSeconds > 0 && setCooldown(d.retryAfterSeconds))
      .catch(() => {});
  }, []);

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
    releaseMic();
    setPhase("idle");
    setSession(null);
    setSlipId("");
    setSlipData(EMPTY);
    setTranscript("");
    setRec("idle");
    setConfirmed(false);
    setMessage("");
  }, [mobile]);

  const report = useCallback(() => {
    if (phase === "verified" && confirmed && slipId && session) {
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
    setUploading(true);
    setMessage("");
    setConfirmed(false);
    try {
      const blob = await compressImage(file);
      const form = new FormData();
      form.append("slip", blob, "slip.jpg");
      form.append("verificationId", session.verificationId);
      form.append("secret", session.secret);
      const res = await fetch("/api/emergency/slip", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not upload the slip");
      setSlipId(data.slipId);
    } catch (err) {
      setMessage(err.message);
    } finally {
      setUploading(false);
    }
  };

  const sendAudio = async (blob) => {
    setRec("processing");
    try {
      const form = new FormData();
      form.append("audio", blob, "voice");
      form.append("verificationId", session.verificationId);
      form.append("secret", session.secret);
      const res = await fetch("/api/emergency/voice", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not read the recording");
      setTranscript(data.transcript || "");
      // Only overwrite what was understood, so a second recording can add missing details.
      setSlipData((prev) => {
        const next = { ...prev };
        for (const [key] of FIELDS) if (data.extracted?.[key] != null) next[key] = data.extracted[key];
        return next;
      });
      setConfirmed(false);
    } catch (err) {
      setMessage(err.message);
    } finally {
      setRec("idle");
    }
  };

  const startRecording = async () => {
    setMessage("");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setMessage("Voice input is not supported in this browser. Please type the details.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported(t));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const chunks = [];
      recorder.ondataavailable = (ev) => ev.data.size && chunks.push(ev.data);
      recorder.onstop = () => {
        releaseMic();
        sendAudio(new Blob(chunks, { type: recorder.mimeType || "audio/webm" }));
      };
      recorderRef.current = recorder;
      recorder.start();
      setRec("recording");
      setSecondsLeft(MAX_RECORD_SECONDS);
      tickRef.current = setInterval(() => {
        setSecondsLeft((s) => {
          if (s <= 1) recorderRef.current?.state === "recording" && recorderRef.current.stop();
          return s - 1;
        });
      }, 1000);
    } catch {
      releaseMic();
      setMessage("Microphone access was blocked. Please type the details instead.");
    }
  };

  const stopRecording = () => {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  };

  const setField = (key, value) => {
    setConfirmed(false);
    setSlipData((prev) => ({ ...prev, [key]: value === "" ? null : value }));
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

      {phase === "verified" && (
        <>
          <p className="flex items-center gap-2 text-sm text-green-700">
            <CheckCircle className="h-4 w-4" /> Phone verified {maskedMobile && `(${maskedMobile})`}
          </p>

          <div className="space-y-2">
            <p className="text-sm">Step 2: upload a clear photo of the doctor&apos;s slip. The blood bank will see it to verify your request.</p>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded bg-gray-800 px-4 py-2 text-white">
              {uploading ? <Loader className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
              {uploading ? "Uploading..." : slipId ? "Replace slip photo" : "Upload slip photo"}
              <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleFile} disabled={uploading} />
            </label>
            {slipId && <p className="flex items-center gap-2 text-sm text-green-700"><CheckCircle className="h-4 w-4" /> Slip uploaded</p>}
          </div>

          {slipId && (
            <div className="space-y-3">
              <p className="text-sm">
                Step 3: tell us the doctor and hospital details. Tap the microphone and speak in <strong>English, Hindi or Gujarati</strong>
                {" "}(the language is detected automatically), or type them below. Say the doctor&apos;s name, registration number, phone,
                hospital name, hospital phone and the date.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                {rec !== "recording" ? (
                  <button type="button" onClick={startRecording} disabled={rec === "processing"}
                    className="inline-flex items-center gap-2 rounded bg-blue-600 px-4 py-2 text-white disabled:opacity-50">
                    {rec === "processing" ? <Loader className="h-4 w-4 animate-spin" /> : <Mic className="h-4 w-4" />}
                    {rec === "processing" ? "Reading your voice..." : transcript ? "Record again" : "Speak the details"}
                  </button>
                ) : (
                  <button type="button" onClick={stopRecording} className="inline-flex items-center gap-2 rounded bg-red-600 px-4 py-2 text-white">
                    <Square className="h-4 w-4" /> Stop ({secondsLeft}s)
                  </button>
                )}
                {rec === "recording" && <span className="text-sm text-red-500">Recording...</span>}
              </div>
              <p className="text-xs text-gray-500">Your voice is sent to OpenAI only to fill this form. It is not stored.</p>
              {transcript && <p className="text-sm text-gray-400">We heard: &ldquo;{transcript}&rdquo;</p>}

              <div className="grid gap-3 sm:grid-cols-2">
                {FIELDS.map(([key, label]) => (
                  <label key={key} className="text-sm">
                    {label}
                    <input
                      type="text"
                      value={slipData[key] ?? ""}
                      onChange={(e) => setField(key, e.target.value)}
                      className="mt-1 w-full rounded border px-2 py-1"
                    />
                  </label>
                ))}
              </div>
              <p className="text-xs text-gray-500">Check every field. At least the doctor name and one phone number are needed.</p>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-1" />
                I confirm these details match the doctor&apos;s slip. The blood bank will call the doctor or hospital to verify.
              </label>
            </div>
          )}
        </>
      )}

      {message && <p className="text-sm text-red-600">{message}</p>}
    </section>
  );
}
