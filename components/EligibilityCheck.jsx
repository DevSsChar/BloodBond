"use client";
import React, { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { evaluate, validateInput } from "@/lib/eligibilityRules.js";

// All wording in one place so it can be translated later. English only for now.
const TEXT = {
  title: "Can I donate blood?",
  intro: "Answer a few questions to see if you can likely donate whole blood. This is a pre-check only: a doctor at the blood centre makes the final decision on the day.",
  privacyVisitor: "Nothing you enter leaves your device. Your answers and your result are not sent to us, stored or logged. They disappear when you close this page.",
  privacyDonor: "Your answers are used to work out the result and are never stored. If you choose to save the result, only the result, a category and a date are kept.",
  eligible: "You can likely donate today.",
  eligibleHelp: "Bring an ID, and don't come on an empty stomach.",
  eatFirst: "Please eat a proper meal first. Donating on an empty stomach is not allowed.",
  deferred: "You can't donate just yet.",
  permanent: "Thank you for wanting to give blood.",
  permanentHelp: "From what you told us, you can't donate blood. If a doctor reviews this later, you can check again at any time. You can still help in other ways, like volunteering at camps or encouraging others to donate.",
  haemoglobinHelp: "Please see a doctor. You can check again after 3 months.",
  doctor: "A doctor at the blood centre makes the final decision on the day.",
  otherWays: "Other ways to help",
  waysList: ["Share BloodBond with friends and family", "Invite someone from your group to donate", "Join a donation camp later"],
  saveAsk: "Save this result to my profile",
  saveWhy: "We'll remind you on that date, and you won't get donation alerts until then.",
  saved: "Saved. Your profile now shows this result.",
  signInToSave: "Sign in as a donor to save this and get a reminder.",
  notAvailable: "The eligibility checker is not switched on yet."
};

const REASONS = {
  age: "You need to be at least 18 to donate.",
  weight: "You need to weigh at least 45 kg to donate. You can check again once you have gained weight.",
  haemoglobin: "Your haemoglobin is below the level needed to donate.",
  last_donation: "You need to wait after your last donation so your body can recover.",
  tattoo: "After a tattoo or piercing you need to wait before donating.",
  illness: "After a fever, cold or flu you need to wait before donating.",
  medicine: "After a course of medicine you need to wait before donating.",
  surgery: "After surgery you need to wait before donating.",
  alcohol: "You shouldn't donate soon after drinking alcohol.",
  pregnancy: "During pregnancy, after delivery, and while breastfeeding you need to wait before donating."
};

const fmt = (d) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

const EMPTY = {
  age: "", dob: "", weight: "", gender: "", firstTime: "", lastDonation: "",
  permanent: "", hb: "", tattoo: "", illness: "", medicine: "",
  surgeryType: "none", surgeryDate: "", pregState: "none", pregDate: "", alcohol: "", eaten: ""
};

export function useEligibilityConfig() {
  const [config, setConfig] = useState({ loaded: false, enabled: false });
  useEffect(() => {
    let alive = true;
    fetch("/api/eligibility/config")
      .then((r) => (r.ok ? r.json() : { enabled: false }))
      .then((c) => alive && setConfig({ loaded: true, enabled: Boolean(c.enabled) }))
      .catch(() => alive && setConfig({ loaded: true, enabled: false }));
    return () => { alive = false; };
  }, []);
  return config;
}

const inputCls = "w-full px-3 py-2 border border-[var(--border-color)] rounded-md bg-[var(--card-background)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#ef4444]";

function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-[var(--text-primary)] mb-1">{label}</span>
      {children}
      {hint && <span className="block text-xs text-[var(--text-secondary)] mt-1">{hint}</span>}
    </label>
  );
}

function YesNo({ value, onChange }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={inputCls} required>
      <option value="">Choose...</option>
      <option value="no">No</option>
      <option value="yes">Yes</option>
    </select>
  );
}

function Result({ result, saved, donor, onSave, saving, saveError }) {
  const { result: r, category, eligibleFrom, reasons, notes } = result;
  const when = eligibleFrom ? fmt(eligibleFrom) : null;
  const showHelp = r !== "eligible";
  return (
    <div className="mt-8 rounded-lg border border-[var(--border-color)] p-5 bg-[var(--card-background)] space-y-3" role="status">
      {r === "eligible" && (
        <>
          <h2 className="text-xl font-semibold text-green-700">{TEXT.eligible}</h2>
          <p className="text-[var(--text-primary)]">{TEXT.eligibleHelp}</p>
        </>
      )}
      {r === "deferred" && (
        <>
          <h2 className="text-xl font-semibold text-[#b45309]">{TEXT.deferred}</h2>
          <ul className="list-disc pl-5 text-[var(--text-primary)] space-y-1">
            {reasons.map((x) => <li key={x.category}>{REASONS[x.category]} You can donate from <strong>{fmt(x.eligibleFrom)}</strong>.</li>)}
          </ul>
          {category === "haemoglobin" && <p className="text-[var(--text-primary)]">{TEXT.haemoglobinHelp}</p>}
          <p className="text-[var(--text-primary)]">The earliest date for all of this is <strong>{when}</strong>.</p>
        </>
      )}
      {r === "permanent" && (
        <>
          <h2 className="text-xl font-semibold text-[var(--text-primary)]">{TEXT.permanent}</h2>
          <p className="text-[var(--text-primary)]">{category === "age" ? "Because of the age limits for donating blood, you can't donate. You can still help in other ways, like volunteering at camps or encouraging others to donate." : TEXT.permanentHelp}</p>
        </>
      )}
      {notes.includes("eat_first") && <p className="text-[var(--text-primary)]">{TEXT.eatFirst}</p>}
      <p className="text-sm text-[var(--text-secondary)]">{TEXT.doctor}</p>

      {showHelp && (
        <div>
          <h3 className="font-medium text-[var(--text-primary)] mb-1">{TEXT.otherWays}</h3>
          <ul className="list-disc pl-5 text-sm text-[var(--text-secondary)] space-y-1">
            {TEXT.waysList.map((w) => <li key={w}>{w}</li>)}
          </ul>
          <div className="flex flex-wrap gap-3 mt-3">
            <button
              type="button"
              className="px-3 py-1.5 rounded border border-[var(--border-color)] text-sm text-[var(--text-primary)]"
              onClick={() => navigator.clipboard?.writeText(window.location.origin)}
            >
              Copy BloodBond link
            </button>
            <Link href={donor ? "/dashboard/donor" : "/donate"} className="px-3 py-1.5 rounded border border-[var(--border-color)] text-sm text-[var(--text-primary)]">
              See donation drives
            </Link>
          </div>
        </div>
      )}

      {donor ? (
        saved ? (
          <p className="text-green-700">{TEXT.saved}</p>
        ) : (
          <div>
            {r === "deferred" && <p className="text-sm text-[var(--text-secondary)] mb-2">{TEXT.saveWhy}</p>}
            <button type="button" onClick={onSave} disabled={saving} className="px-4 py-2 rounded bg-[#ef4444] text-white disabled:opacity-60">
              {saving ? "Saving..." : TEXT.saveAsk}
            </button>
            {saveError && <p className="text-sm text-red-600 mt-2">{saveError}</p>}
          </div>
        )
      ) : (
        r !== "eligible" && <p className="text-sm text-[var(--text-secondary)]">{TEXT.signInToSave} <Link href="/login" className="underline text-[#ef4444]">Sign in</Link></p>
      )}
    </div>
  );
}

/**
 * The checker. For a visitor the rules run right here in the browser and nothing is sent anywhere.
 * For a signed-in registered donor the profile is filled in from their account, and they may save the result.
 */
export default function EligibilityCheck({ embedded = false }) {
  const config = useEligibilityConfig();
  const { status } = useSession();
  const [f, setF] = useState(EMPTY);
  const [donor, setDonor] = useState(null); // { profile, check, cooldown } for a registered donor, null for everyone else
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const set = (k) => (v) => { setF((p) => ({ ...p, [k]: v })); setResult(null); setSaved(false); };
  const input = (k, type = "text", extra = {}) => (
    <input type={type} value={f[k]} onChange={(e) => set(k)(e.target.value)} className={inputCls} {...extra} />
  );

  // Only a signed-in account asks the server who it is. This sends no answers.
  useEffect(() => {
    if (!config.enabled || status !== "authenticated") return;
    let alive = true;
    fetch("/api/eligibility", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive || !d) return;
        setDonor(d);
        setF((p) => ({ ...p, weight: String(d.profile.weight ?? "") }));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [config.enabled, status]);

  const gender = donor ? donor.profile.gender : f.gender || null;

  const buildRaw = () => {
    const weight = f.weight === "" ? NaN : Number(f.weight);
    const profile = donor
      ? { ...donor.profile, weight }
      : {
          weight,
          gender,
          firstTime: f.firstTime === "yes",
          lastDonationDate: f.firstTime === "yes" || !f.lastDonation ? null : f.lastDonation,
          ...(f.dob ? { dob: f.dob } : { age: f.age === "" ? NaN : Number(f.age) })
        };
    const answers = { permanentCondition: f.permanent === "yes", eaten: f.eaten === "yes" };
    if (f.hb !== "") answers.haemoglobin = Number(f.hb);
    for (const k of ["tattoo", "illness", "medicine", "alcohol"]) if (f[k]) answers[k] = f[k];
    if (f.surgeryType !== "none") answers.surgery = { type: f.surgeryType, date: f.surgeryDate };
    if (gender !== "male" && f.pregState !== "none") {
      answers.pregnancy = { state: f.pregState, ...(f.pregDate ? { date: f.pregDate } : {}) };
    }
    return { profile, answers };
  };

  const submit = (e) => {
    e.preventDefault();
    setError("");
    setSaved(false);
    const parsed = validateInput(buildRaw(), new Date());
    if (!parsed.ok) { setResult(null); setError(parsed.error); return; }
    setResult(evaluate(parsed.value, new Date()));
  };

  const save = async () => {
    setSaving(true);
    setSaveError("");
    try {
      const raw = buildRaw();
      const res = await fetch("/api/eligibility", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: raw.answers, weight: raw.profile.weight })
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Could not save");
      setResult({ ...body, eligibleFrom: body.eligibleFrom ? new Date(body.eligibleFrom) : null, reasons: body.reasons.map((x) => ({ ...x, eligibleFrom: new Date(x.eligibleFrom) })) });
      setSaved(true);
    } catch (err) {
      setSaveError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (!config.loaded) return null;
  if (!config.enabled) return <p className="text-[var(--text-secondary)]">{TEXT.notAvailable}</p>;

  return (
    <div className={embedded ? "" : "max-w-2xl mx-auto py-10 px-4 sm:px-6"}>
      <h1 className="text-2xl font-extrabold text-[var(--text-primary)] mb-2">{TEXT.title}</h1>
      <p className="text-[var(--text-secondary)] mb-2">{TEXT.intro}</p>
      <p className="text-sm text-[var(--text-secondary)] mb-6">{donor ? TEXT.privacyDonor : TEXT.privacyVisitor}</p>

      {donor?.cooldown?.in_cooldown && (
        <p className="mb-4 text-sm border-l-4 border-[#ef4444] pl-3 text-[var(--text-primary)]">
          {donor.cooldown.permanent
            ? "Your saved result says you can't donate."
            : `You are currently marked as not available until ${fmt(donor.cooldown.eligible_at)}.`}
        </p>
      )}

      <form onSubmit={submit} className="space-y-6">
        <fieldset className="grid gap-4 md:grid-cols-2">
          <legend className="sr-only">About you</legend>
          {!donor && (
            <>
              <Field label="Age *">{input("age", "number", { min: 5, max: 120, required: !f.dob })}</Field>
              <Field label="Date of birth" hint="Optional, but more exact">{input("dob", "date")}</Field>
              <Field label="Gender">
                <select value={f.gender} onChange={(e) => set("gender")(e.target.value)} className={inputCls}>
                  <option value="">Prefer not to say</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </Field>
              <Field label="Is this your first donation? *"><YesNo value={f.firstTime} onChange={set("firstTime")} /></Field>
              {f.firstTime === "no" && <Field label="Date of your last donation">{input("lastDonation", "date")}</Field>}
            </>
          )}
          <Field label="Weight (kg) *">{input("weight", "number", { min: 20, max: 250, step: "0.1", required: true })}</Field>
        </fieldset>

        <fieldset className="grid gap-4 md:grid-cols-2">
          <legend className="sr-only">Your health</legend>
          <Field label="Has a doctor ever told you that you can never donate blood? *" hint="For example a long-term infection, cancer, heart disease or epilepsy.">
            <YesNo value={f.permanent} onChange={set("permanent")} />
          </Field>
          <Field label="Haemoglobin (g/dL)" hint="Optional. Leave blank if you don't know.">{input("hb", "number", { min: 3, max: 25, step: "0.1" })}</Field>
          <Field label="Date of your last tattoo or piercing" hint="Leave blank if none, or if it was long ago.">{input("tattoo", "date")}</Field>
          <Field label="Date you recovered from a fever, cold or flu" hint="Leave blank if none.">{input("illness", "date")}</Field>
          <Field label="Date of the last dose of any medicine course" hint="For example antibiotics. Leave blank if none.">{input("medicine", "date")}</Field>
          <Field label="Date you last drank alcohol" hint="Leave blank if you haven't.">{input("alcohol", "date")}</Field>
          <Field label="Surgery">
            <select value={f.surgeryType} onChange={(e) => set("surgeryType")(e.target.value)} className={inputCls}>
              <option value="none">None recently</option>
              <option value="major">Major surgery</option>
              <option value="minor">Minor surgery or a tooth removed</option>
            </select>
          </Field>
          {f.surgeryType !== "none" && <Field label="Date of the surgery *">{input("surgeryDate", "date", { required: true })}</Field>}
          {gender !== "male" && (
            <>
              <Field label="Pregnancy">
                <select value={f.pregState} onChange={(e) => set("pregState")(e.target.value)} className={inputCls}>
                  <option value="none">Not applicable</option>
                  <option value="pregnant">Pregnant now</option>
                  <option value="delivered">Gave birth, or breastfeeding</option>
                  <option value="miscarriage">Miscarriage or abortion</option>
                </select>
              </Field>
              {(f.pregState === "delivered" || f.pregState === "miscarriage") && <Field label="Date *">{input("pregDate", "date", { required: true })}</Field>}
            </>
          )}
          <Field label="Have you eaten in the last 4 hours? *"><YesNo value={f.eaten} onChange={set("eaten")} /></Field>
        </fieldset>

        {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
        <button type="submit" className="w-full py-3 px-4 rounded-md text-white font-medium bg-[#ef4444] hover:bg-[#ef4444]/90">Check my eligibility</button>
      </form>

      {result && <Result result={result} saved={saved} donor={donor} onSave={save} saving={saving} saveError={saveError} />}
    </div>
  );
}
