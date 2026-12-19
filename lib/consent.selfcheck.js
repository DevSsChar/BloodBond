import assert from "node:assert/strict";
import { NOTICE_VERSION, LANGUAGES, PURPOSES, PURPOSE_IDS, NOTICES, UI_TEXT, normaliseLanguage, noticeFor } from "./consentNotices.js";
import { PRIVACY, TERMS, POLICY_TITLES } from "./policyText.js";
import { parseRegistrationConsents, parseConsentChange, isErasureRequest } from "./consentRules.js";

const codes = LANGUAGES.map((l) => l.code);
assert.deepEqual(codes, ["en", "hi", "gu"]);
assert.match(NOTICE_VERSION, /\S/);

// every purpose has a title and text in every language, and nothing is blank
for (const purpose of PURPOSE_IDS) {
  for (const code of codes) {
    const n = NOTICES[purpose]?.[code];
    assert.ok(n?.title?.trim() && n?.text?.trim(), `notice missing: ${purpose}/${code}`);
  }
}
assert.deepEqual(Object.keys(NOTICES).sort(), [...PURPOSE_IDS].sort());

// screen labels: same keys in every language
const enKeys = Object.keys(UI_TEXT.en).sort();
for (const code of codes) {
  assert.deepEqual(Object.keys(UI_TEXT[code]).sort(), enKeys, `UI_TEXT keys differ for ${code}`);
  for (const key of enKeys) assert.ok(UI_TEXT[code][key].trim() !== "", `blank UI_TEXT ${code}.${key}`);
}

// Privacy and Terms: same number of sections in every language, none blank, titles present
for (const [name, doc] of [["privacy", PRIVACY], ["terms", TERMS]]) {
  for (const code of codes) {
    assert.ok(POLICY_TITLES[name][code], `title missing ${name}/${code}`);
    assert.equal(doc[code].length, doc.en.length, `${name}/${code} section count differs`);
    for (const s of doc[code]) assert.ok(s.heading.trim() && s.body.trim(), `blank section in ${name}/${code}`);
  }
}

// only the base purpose is required
assert.deepEqual(PURPOSE_IDS.filter((p) => PURPOSES[p].required), ["personal_data"]);

// language and notice lookup
assert.equal(normaliseLanguage("hi"), "hi");
assert.equal(normaliseLanguage("fr"), "en");
assert.equal(normaliseLanguage(undefined), "en");
assert.equal(noticeFor("analytics", "gu"), NOTICES.analytics.gu);
assert.equal(noticeFor("nope", "en"), null);

// registration: the base consent must be exactly true
assert.equal(parseRegistrationConsents(undefined).ok, false);
assert.equal(parseRegistrationConsents(null).ok, false);
assert.equal(parseRegistrationConsents({}).ok, false);
assert.equal(parseRegistrationConsents({ personal_data: false }).ok, false);
assert.equal(parseRegistrationConsents({ personal_data: "true" }).ok, false);
assert.equal(parseRegistrationConsents("personal_data").ok, false);
assert.equal(parseRegistrationConsents([true]).ok, false);
assert.equal(parseRegistrationConsents({ personal_data: true, hacked: true }).ok, false);
assert.equal(parseRegistrationConsents({ personal_data: true, analytics: "yes" }).ok, false);
assert.deepEqual(parseRegistrationConsents({ personal_data: true }), { ok: true, granted: ["personal_data"] });
assert.deepEqual(
  parseRegistrationConsents({ personal_data: true, analytics: true, health_card: false }),
  { ok: true, granted: ["personal_data", "analytics"] }
);

// changing consent later
assert.deepEqual(parseConsentChange({ purpose: "analytics", granted: false, language: "hi" }), { ok: true, purpose: "analytics", granted: false, language: "hi" });
assert.deepEqual(parseConsentChange({ purpose: "analytics", granted: true }), { ok: true, purpose: "analytics", granted: true, language: "en" });
assert.equal(parseConsentChange({ purpose: "bogus", granted: true }).ok, false);
assert.equal(parseConsentChange({ purpose: "analytics", granted: "no" }).ok, false);
assert.equal(parseConsentChange({ purpose: "analytics" }).ok, false);
assert.equal(parseConsentChange(null).ok, false);

// only withdrawing the base consent asks for erasure
assert.equal(isErasureRequest("personal_data", false), true);
assert.equal(isErasureRequest("personal_data", true), false);
assert.equal(isErasureRequest("analytics", false), false);

console.log("consent self-check ok");
