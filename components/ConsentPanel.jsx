"use client";
import React, { useEffect, useState, useCallback } from "react";
import { LANGUAGES, NOTICES, PURPOSES, PURPOSE_IDS, UI_TEXT, NOTICE_VERSION } from "@/lib/consentNotices.js";

const LANG_KEY = "bloodbond_consent_language";

/** Language choice, remembered in this browser. Starts in English. */
function useLanguage() {
  const [language, setLanguage] = useState("en");
  useEffect(() => {
    try {
      const saved = localStorage.getItem(LANG_KEY);
      if (LANGUAGES.some((l) => l.code === saved)) setLanguage(saved);
    } catch { /* storage unavailable: stay on English */ }
  }, []);
  const change = (code) => {
    setLanguage(code);
    try { localStorage.setItem(LANG_KEY, code); } catch { /* ignore */ }
  };
  return [language, change];
}

/** Whether the consent feature is switched on, and the grievance contact. */
export function useConsentConfig() {
  const [config, setConfig] = useState({ loaded: false, enabled: false, grievance_email: null });
  useEffect(() => {
    let alive = true;
    fetch("/api/consent/config")
      .then((r) => (r.ok ? r.json() : { enabled: false }))
      .then((c) => alive && setConfig({ loaded: true, enabled: Boolean(c.enabled), grievance_email: c.grievance_email || null }))
      .catch(() => alive && setConfig({ loaded: true, enabled: false, grievance_email: null }));
    return () => { alive = false; };
  }, []);
  return config;
}

function LanguagePicker({ language, onChange }) {
  const t = UI_TEXT[language];
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-[var(--text-secondary)]">{t.language}:</span>
      {LANGUAGES.map((l) => (
        <button
          key={l.code}
          type="button"
          onClick={() => onChange(l.code)}
          aria-pressed={language === l.code}
          className={`px-2 py-1 rounded border text-xs ${
            language === l.code
              ? "bg-[#ef4444] text-white border-[#ef4444]"
              : "border-[var(--border-color)] text-[var(--text-primary)]"
          }`}
        >
          {l.label}
        </button>
      ))}
    </div>
  );
}

/**
 * The required box on the donor sign-up form. The donor cannot submit until it is ticked.
 * Shows the notice text in the chosen language.
 */
export function RegistrationConsent({ checked, onChange, language, onLanguageChange, showError }) {
  const t = UI_TEXT[language];
  const notice = NOTICES.personal_data[language];
  return (
    <div className="rounded-md border border-[var(--border-color)] p-4 space-y-3 bg-[var(--card-background)]">
      <LanguagePicker language={language} onChange={onLanguageChange} />
      <p className="text-sm text-[var(--text-secondary)]">{notice.text}</p>
      <label className="flex items-start gap-3 text-sm text-[var(--text-primary)]">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-1 h-4 w-4 accent-[#ef4444]"
          required
        />
        <span>
          {t.agreePrefix}
          <a href="/terms" target="_blank" rel="noopener noreferrer" className="text-[#ef4444] underline">{t.terms}</a>
          {t.and}
          <a href="/privacy" target="_blank" rel="noopener noreferrer" className="text-[#ef4444] underline">{t.privacy}</a>
          {t.agreeSuffix} *
        </span>
      </label>
      {showError && !checked && <p className="text-sm text-red-600">{t.agreeRequired}</p>}
      <p className="text-xs text-[var(--text-secondary)]">{t.version}: {NOTICE_VERSION}</p>
    </div>
  );
}

/** Dashboard Settings tab: every purpose with its notice, status and a give or withdraw button. */
export default function ConsentPanel() {
  const [language, setLanguage] = useLanguage();
  const [state, setState] = useState({ loading: true, error: false, data: null });
  const [busy, setBusy] = useState(null);
  const [message, setMessage] = useState(null);
  const t = UI_TEXT[language];

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/consent", { cache: "no-store" });
      if (!r.ok) throw new Error("load");
      setState({ loading: false, error: false, data: await r.json() });
    } catch {
      setState({ loading: false, error: true, data: null });
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const change = async (purpose, granted) => {
    if (!granted && PURPOSES[purpose].required && !window.confirm(t.withdrawBaseWarning)) return;
    setBusy(purpose);
    setMessage(null);
    try {
      const r = await fetch("/api/consent", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ purpose, granted, language })
      });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error || t.loadError);
      if (body.erasure_requested) setMessage(t.erasureRequested);
      await load();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(null);
    }
  };

  if (state.loading) return null;
  if (state.error) return <p className="text-sm text-red-600">{t.loadError}</p>;
  if (!state.data) return null;
  const { consents, grievance_email } = state.data;

  return (
    <section className="rounded-lg border border-[var(--border-color)] p-4 space-y-4 bg-[var(--card-background)]" aria-labelledby="consent-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="consent-title" className="text-lg font-semibold text-[var(--text-primary)]">{t.panelTitle}</h3>
        <LanguagePicker language={language} onChange={setLanguage} />
      </div>
      <p className="text-sm text-[var(--text-secondary)]">{t.panelIntro}</p>

      {PURPOSE_IDS.map((purpose) => {
        const row = consents[purpose];
        const isGranted = row?.status === "granted";
        const notice = NOTICES[purpose][language];
        const label = isGranted ? t.granted : row?.status === "withdrawn" ? t.withdrawn : t.notGiven;
        return (
          <div key={purpose} className="border-t border-[var(--border-color)] pt-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium text-[var(--text-primary)]">
                {notice.title}{" "}
                <span className="text-xs text-[var(--text-secondary)]">({PURPOSES[purpose].required ? t.required : t.optional})</span>
              </p>
              <span className={`text-xs px-2 py-1 rounded ${isGranted ? "bg-green-100 text-green-800" : "bg-gray-100 text-gray-700"}`}>{label}</span>
            </div>
            <p className="text-sm text-[var(--text-secondary)]">{notice.text}</p>
            {row && <p className="text-xs text-[var(--text-secondary)]">{t.version}: {row.notice_version}</p>}
            <button
              type="button"
              disabled={busy === purpose}
              onClick={() => change(purpose, !isGranted)}
              className={`px-3 py-1.5 rounded text-sm text-white ${busy === purpose ? "bg-gray-400" : isGranted ? "bg-gray-600 hover:bg-gray-700" : "bg-[#ef4444] hover:bg-[#ef4444]/90"}`}
            >
              {busy === purpose ? t.saving : isGranted ? t.withdraw : t.give}
            </button>
          </div>
        );
      })}

      {message && <p className="text-sm text-[var(--text-primary)] border-l-4 border-[#ef4444] pl-3">{message}</p>}
      <p className="text-xs text-[var(--text-secondary)]">
        {t.grievance}: {grievance_email ? <a className="underline" href={`mailto:${grievance_email}`}>{grievance_email}</a> : t.grievanceUnset}
      </p>
    </section>
  );
}

/** Shown on the donor dashboard until the donor has reviewed and given the base consent. */
export function ConsentBanner({ onReview }) {
  const [language] = useLanguage();
  const [needsReview, setNeedsReview] = useState(false);
  useEffect(() => {
    let alive = true;
    fetch("/api/consent", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => alive && setNeedsReview(Boolean(d?.needs_review)))
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  if (!needsReview) return null;
  const t = UI_TEXT[language];
  return (
    <div className="rounded-md border border-yellow-300 bg-yellow-50 p-4 flex flex-wrap items-center justify-between gap-3" role="status">
      <div>
        <p className="font-medium text-yellow-900">{t.bannerTitle}</p>
        <p className="text-sm text-yellow-800">{t.bannerText}</p>
      </div>
      <button type="button" onClick={onReview} className="px-3 py-1.5 rounded bg-[#ef4444] text-white text-sm">{t.bannerButton}</button>
    </div>
  );
}

/** "Who accessed my details": the donor's own entries from the audit log. */
export function AccessList() {
  const [language] = useLanguage();
  const [state, setState] = useState({ loading: true, error: false, entries: [] });
  const t = UI_TEXT[language];
  useEffect(() => {
    let alive = true;
    fetch("/api/audit/my-access", { cache: "no-store" })
      .then((r) => { if (!r.ok) throw new Error("load"); return r.json(); })
      .then((d) => alive && setState({ loading: false, error: false, entries: d.entries || [] }))
      .catch(() => alive && setState({ loading: false, error: true, entries: [] }));
    return () => { alive = false; };
  }, []);

  if (state.loading) return null;
  const describe = (e) => {
    if (e.action === "donor_details_viewed") return `${e.by} ${t.accessViewed}`;
    if (e.action === "donor_contacted") return `${e.by} ${t.accessContacted}`;
    return `${t.accessConsent}: ${NOTICES[e.purpose]?.[language]?.title || e.purpose}`;
  };
  return (
    <section className="rounded-lg border border-[var(--border-color)] p-4 space-y-3 bg-[var(--card-background)]" aria-labelledby="access-title">
      <h3 id="access-title" className="text-lg font-semibold text-[var(--text-primary)]">{t.accessTitle}</h3>
      {state.error && <p className="text-sm text-red-600">{t.loadError}</p>}
      {!state.error && state.entries.length === 0 && <p className="text-sm text-[var(--text-secondary)]">{t.accessEmpty}</p>}
      <ul className="space-y-2">
        {state.entries.map((e, i) => (
          <li key={i} className="text-sm text-[var(--text-primary)] flex flex-wrap justify-between gap-2 border-t border-[var(--border-color)] pt-2">
            <span>{describe(e)}</span>
            <span className="text-[var(--text-secondary)]">{new Date(e.at).toLocaleString()}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Settings-tab block: consent panel plus the access list. Renders nothing while the feature is off. */
export function ConsentSection() {
  const config = useConsentConfig();
  if (!config.enabled) return null;
  return (
    <div className="space-y-6">
      <ConsentPanel />
      <AccessList />
    </div>
  );
}

export { useLanguage };
