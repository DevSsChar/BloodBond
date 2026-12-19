"use client";
import React from "react";
import { LANGUAGES, NOTICE_VERSION, UI_TEXT } from "@/lib/consentNotices.js";
import { PRIVACY, TERMS, POLICY_TITLES } from "@/lib/policyText.js";
import { useConsentConfig, useLanguage } from "@/components/ConsentPanel";

/** Public Privacy Policy or Terms of Service page in English, Hindi or Gujarati. */
export default function PolicyPage({ kind }) {
  const [language, setLanguage] = useLanguage();
  const config = useConsentConfig();
  const sections = (kind === "privacy" ? PRIVACY : TERMS)[language];
  const t = UI_TEXT[language];
  return (
    <div className="max-w-3xl mx-auto py-10 px-4 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h1 className="text-3xl font-bold text-[var(--text-primary)]">{POLICY_TITLES[kind][language]}</h1>
        <div className="flex items-center gap-2 text-sm">
          <span className="text-[var(--text-secondary)]">{t.language}:</span>
          {LANGUAGES.map((l) => (
            <button
              key={l.code}
              type="button"
              onClick={() => setLanguage(l.code)}
              aria-pressed={language === l.code}
              className={`px-2 py-1 rounded border text-xs ${
                language === l.code ? "bg-[#ef4444] text-white border-[#ef4444]" : "border-[var(--border-color)] text-[var(--text-primary)]"
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
      </div>
      <p className="text-xs text-[var(--text-secondary)] mb-6">{t.version}: {NOTICE_VERSION}</p>
      <div className="space-y-6">
        {sections.map((s, i) => (
          <section key={i}>
            <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-1">{i + 1}. {s.heading}</h2>
            <p className="text-[var(--text-secondary)] leading-relaxed">{s.body}</p>
            {/* the grievance section is the one before the last in the privacy policy, the last in the terms */}
            {((kind === "privacy" && i === sections.length - 2) || (kind === "terms" && i === sections.length - 1)) && (
              <p className="mt-2 text-sm text-[var(--text-primary)]">
                {t.grievance}:{" "}
                {config.grievance_email
                  ? <a className="underline text-[#ef4444]" href={`mailto:${config.grievance_email}`}>{config.grievance_email}</a>
                  : t.grievanceUnset}
              </p>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
