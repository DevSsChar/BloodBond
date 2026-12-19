# Feature 11: Consent records and audit log

Branch: `feat/consent-audit-log` (not committed yet)
Switch: `FEATURE_CONSENT` (default **off**)
Status: built and tested; screens not yet tried in a browser.

---

## 1. What this feature does, in plain words

1. A donor must **agree to the Terms of Service and Privacy Policy** before they can register. The agreement is saved as a *consent record*.
2. After registering, a donor can **give or withdraw** their consents from the Settings tab of their dashboard, in **English, Hindi or Gujarati**.
3. Every time a **blood bank or hospital sees or contacts a donor's details**, an entry is written to an **audit log**. Every consent change is written there too.
4. The audit log is **append-only and hash-chained**, so changing or deleting an old entry can be detected.
5. A bank or hospital can see **its own** entries. (A donor-facing "who accessed my details" list was built here first and removed again in feature 7, see `donor-masking.md`.) A script can prove the whole chain is intact.

The purpose is the DPDP Act (India's data protection law) for **personal information**.

### What it does NOT change
- Thank-you and eligibility emails are **not** tied to consent. They send as before.
- Emergency alerts stay on the existing `is_critical_ready` switch.
- `lib/donations.js`, the donation-emails cron, `ScheduledEmail` and `models/Doner.js` are untouched.
- With the switch off, nothing new runs and registration behaves exactly as before.

---

## 2. Decisions you made (and where they show up)

| Decision | Result |
|---|---|
| Emails are not based on consent | No email gating anywhere |
| Consent captured at registration and in the Settings tab | Required checkbox in `DonorForm`; `ConsentPanel` in the Settings tab |
| Withdrawing stops messages but keeps the donor visible, then later "Request erasure" for the base consent | Withdrawing the base consent records an **erasure request**; nothing is deleted automatically |
| Audit scope: consent changes plus donor access | Four actions: `consent_granted`, `consent_withdrawn`, `donor_details_viewed`, `donor_contacted` |
| Tamper-proofing: hash chain | `lib/auditChain.js` |
| Visibility: donors and organisations see their own; admin later | Two read routes; no admin page yet |
| No children's data | Out of scope; stated in the Privacy Policy |
| Multiple languages | English, Hindi, Gujarati |
| Cannot register without consent; Terms and Privacy pages in the footer | Required box + server check; `/privacy` and `/terms` created |
| Approach 1: separate models | `ConsentRecord` and `AuditLog`; the Donor model is unchanged |

---

## 3. Consent purposes

| Purpose | Required? | Meaning |
|---|---|---|
| `personal_data` | **Yes, to register** | Store and use name, contact, age, weight, blood group and location to run the donor service |
| `health_card` | No | Keep health readings (feature 20, not built yet) |
| `camp_invites` | No | Camp invitations (feature 16, not built yet) |
| `analytics` | No | Anonymous statistics |

Only the registration checkbox covers `personal_data`. The optional ones are given later in Settings. `health_card`, `camp_invites` and `analytics` are recorded now, but no feature uses them yet. Later features will call `hasConsent(donorId, purpose)`.

---

## 4. How it works

### 4.1 Registration
1. The donor form fetches `/api/consent/config`. If the feature is on, it shows the consent box with the notice text, a language picker, and links to `/terms` and `/privacy`.
2. The submit button stays disabled until the box is ticked.
3. The form sends `consents: { personal_data: true }` and `consent_language`.
4. `POST /api/donors/register` **rejects with 400** unless `personal_data` is exactly `true`. Unknown purposes and non-boolean values are also refused. This check runs before anything is written, so calling the API directly cannot skip it.
5. After the donor profile is saved, each consent is written through `setConsent`. If that fails, a newly created donor and the "registration complete" flag are rolled back and the donor is told to try again.

### 4.2 Giving or withdrawing later
`PUT /api/consent` with `{ purpose, granted, language }`:
- The donor is found from the **signed-in user**, never from the request body.
- It is rate-limited to 30 changes per hour per IP.
- The **audit entry is written first**. If it cannot be written, the consent is not changed.
- Withdrawing `personal_data` sets `erasure_requested_at` and the screen shows the grievance contact. Giving it again clears the request.
- The donor is asked to confirm before withdrawing the base consent.

### 4.3 Existing donors
They are not forced to re-register. They see a banner on the dashboard asking them to review and accept the notice. Nothing stops if they ignore it.

### 4.4 The audit log
Every entry holds: `seq`, `prev_hash`, `hash`, `action`, the actor's id, role and display name, the donor ids affected, and for consent entries the purpose and notice version. It holds **no names, emails or phone numbers of donors**.

Hash chain (`lib/auditChain.js`):
- `hash = sha256(seq | prev_hash | created_at | the entry's fields in a fixed form)`.
- The first entry sits on a fixed genesis hash.
- `verifyChain` reports the first broken entry and why: `hash_mismatch` (an entry was edited), `prev_hash_mismatch` (an entry was rewritten along with its hash), or `seq_gap` (an entry was removed).

Writing (`lib/audit.js`):
- Reads the latest entry, builds the next one, inserts it with a unique `seq`.
- If two writers collide, the database refuses the second; it re-reads and retries up to 5 times.
- Writes are always one at a time, never batched.

Append-only (`models/AuditLog.js`): the model throws on `updateOne`, `updateMany`, `findOneAndUpdate`, `replaceOne`, `deleteOne`, `deleteMany`, `findOneAndDelete`, saving an existing entry, and document-level delete or update. No route edits or deletes entries. A correction would be a new entry.

### 4.5 Where access is logged (all fail closed)
If the audit write fails, the details are **not shown** and the caller gets a 503.

| # | Route | Action | Notes |
|---|---|---|---|
| 1 | `GET /api/donors` | `donor_details_viewed` | **One** entry per request with the shown donor ids, deduplicated. Not one per donor, so the chain stays small |
| 2 | `POST /api/donor-contact-request` | `donor_contacted` | If the log write fails, the new request is deleted again |
| 3 | `GET /api/donor-contact-request` (sent list) | `donor_details_viewed` | The list shows donor mobile numbers |
| 4 | `GET /api/bloodbank/drives/[id]/registrations` | `donor_details_viewed` | The list shows registrants' phone numbers |
| 5 | `app/api/requests/route.js` | see below | |

For item 5:
- **Request list (GET):** replacement donors' details are logged as `donor_details_viewed`.
- **Bank-chosen replacement donor (shortage path):** logged as `donor_contacted`; if it cannot be logged, the contact is undone and a 503 returned before anything else changes.
- **Automatic replacement donor:** logged as `donor_contacted`. If it cannot be logged, that donor is skipped and the next candidate is tried. I chose this over failing the whole accept, because stock has already been reduced at that point and a log failure should not leave the request half-done.

When the viewer is not a bank or hospital (for example a normal user looking at their own request list), the entry is still written, with that user's role.

### 4.6 What each person can see
- **Donor:** nothing. The donor-facing list and `GET /api/audit/my-access` were removed in feature 7 (the user decided donors do not need it). The access log is still written, and the donor's own consent changes are still kept.
- **Bank or hospital:** `GET /api/audit/org` returns the last 200 entries they made themselves: action, number of donors, where, when. No donor details. Shown on the new `/access-log` page, linked from the bank and hospital dashboards (under the welcome line, only when the switch is on).
- **Whole chain:** `npm run verify:audit` (needs `MONGODB_URI` set to the database you want to check).

---

## 5. Files

### New
| File | Purpose |
|---|---|
| `models/ConsentRecord.js` | Current consent per donor and purpose (unique on donor + purpose) |
| `models/AuditLog.js` | Append-only, hash-chained log |
| `lib/auditChain.js` | Pure hash and verify functions |
| `lib/audit.js` | Append with retry, `auditDonorAccess`, `verifyStoredChain` |
| `lib/consent.js` | `getConsents`, `hasConsent`, `setConsent` |
| `lib/consentRules.js` | Pure input checks and the erasure rule |
| `lib/consentNotices.js` | Notice text and screen labels in three languages, `NOTICE_VERSION` |
| `lib/policyText.js` | Privacy Policy and Terms text in three languages |
| `lib/auditChain.selfcheck.js`, `lib/consent.selfcheck.js` | Self-checks |
| `app/api/consent/route.js` | Donor reads and changes own consent |
| `app/api/consent/config/route.js` | Public: is the feature on, notice version, grievance email |
| `app/api/audit/org/route.js` | Read route for banks and hospitals (the donor route `my-access` was removed in feature 7) |
| `components/ConsentPanel.jsx` | Registration box, Settings panel, banner |
| `components/PolicyPage.jsx`, `components/AccessLogLink.jsx` | Policy pages, dashboard link |
| `app/privacy/page.js`, `app/terms/page.js` | Public pages the footer already linked to (they were 404s before) |
| `app/access-log/page.js` | Bank and hospital access log |
| `scripts/verify-audit-chain.mjs` | Read-only chain check |

### Edited
`lib/featureFlags.js` (new flag), `app/api/donors/register/route.js`, `app/api/donors/route.js`, `app/api/donor-contact-request/route.js`, `app/api/bloodbank/drives/[id]/registrations/route.js`, `app/api/requests/route.js`, `components/form.jsx`, `app/dashboard/donor/page.js`, `app/dashboard/bloodbank/page.js`, `app/dashboard/hospital/page.js`, `package.json` (three scripts).

---

## 6. How to turn it on and use it

```
FEATURE_CONSENT=true
GRIEVANCE_EMAIL=<the person donors should contact>
```

Without `GRIEVANCE_EMAIL` the pages show placeholder text instead of a contact.

```powershell
npm run check:audit      # hash-chain self-check
npm run check:consent    # notices, languages, input rules
$env:MONGODB_URI = "<database to check>"; npm run verify:audit
```

`verify:audit` prints `OK: N entries, chain intact.` (exit 0) or `BROKEN at entry #N: reason` (exit 1).

---

## 7. What was tested

- Self-checks `check:audit` and `check:consent` pass (written failing first, then made to pass). `check:exchange` still passes.
- ESLint is clean on the touched files.
- A production build of a scratch copy (placeholder env values) compiles; `/privacy` and `/terms` appear in the routes.
- **End-to-end on a throwaway MongoDB, 12 checks, all pass:**
  1. consent given is stored and read back
  2. one deduplicated entry per list view; empty list writes nothing; no contact details in the log
  3. chain verifies
  4. withdrawing the base consent sets an erasure request; withdrawing an optional one does not; giving it again clears it
  5. per-donor and per-organisation queries return the right entries
  6. 12 writers at once keep one unbroken chain
  7. the model refuses edits and deletes
  8. `verify:audit` exits 0 on an intact log
  9. a direct database edit is reported (exit 1) and restoring the entry heals it
  10. a direct delete is reported as a gap
  11. if the audit write fails, the consent change and the donor-detail view are refused
  12. with the switch off, no access entries are written and `hasConsent` returns true

### Not tested
- The routes through real HTTP with a login, and the screens in a browser. No screenshots yet.
- `check:donations`, `check:freshness` and `check:emergency` fail on Node 24 because the `--experimental-default-type` flag in their npm scripts was removed. They fail the same way on a clean tree, so this work did not cause it.

---

## 8. Limits and things to decide

1. **Legal wording.** The Terms, Privacy Policy and consent notices are drafts. They need legal review and a native-speaker check of the Hindi and Gujarati before launch. This is not legal advice.
2. **The chain shows tampering but cannot prevent it.** Someone with full database access could rewrite the whole chain. A daily emailed fingerprint of the latest hash is a possible later addition.
3. **Erasure is manual.** Withdrawing the base consent records the request and tells the donor who to contact. Nothing is deleted automatically. An admin page is planned later.
4. **Audit retention is undecided.** Entries are kept forever for now; a chain cannot drop old entries cleanly.
5. **Alerts notice.** Emergency alerts stay on `is_critical_ready` with no extra notice. Say if you want one next to that switch.
6. **Process items outside the code** (from the DPDP rules you pasted): breach notification, contracts with processors, reporting incidents to CERT-In, and hosting in India are operating tasks, not code.
7. **Fail closed means an audit outage blocks viewing donor details.** The log and the app share one database, so they would normally fail together anyway.
8. **Drive registrations lookup.** The registrations route finds donor ids with one extra query per request (only when the switch is on).

## 9. Rollback

Switch `FEATURE_CONSENT` off: nothing new runs and registration is as before. To remove the code, `git revert` the commit. The `consentrecords` and `auditlogs` collections can stay unused.
