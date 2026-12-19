# Eligibility checker (feature 18)

Branch: `feat/eligibility-checker`, stacked on `feat/consent-audit-log` (merge feature 11 first). Switch it on with `FEATURE_ELIGIBILITY_CHECK=true`. It is off by default.

## What it does

- **Anyone, without logging in,** can open **Check Eligibility** in the navbar (page `/eligibility`), answer a few questions for whole blood, and see the result. For visitors the checking runs in their own browser. Nothing is sent to the server, stored or logged. Bank and hospital accounts do not see the link.
- **A registered donor** gets the same questions in a new **Eligibility** tab on their dashboard, with weight, gender, age and last donation filled in from their profile. They can choose to **save** the result.
- The result is one of three:
  - likely eligible today;
  - not eligible until a date, with the reasons;
  - not eligible at all (permanent).
- Someone who cannot donate sees other ways to help, such as sharing the link or joining a camp later.

## What a saved result changes

- **Deferred:** the donor's existing `next_eligible_at` moves to the later of the post-donation date and the deferral date. Everything that already respects the recovery period blocks them until then: bank search, contact requests, request replacement and drive sign-up.
- **Permanent:** the donor is hidden from bank lists and emergency alerts, `is_critical_ready` is switched off, and drive sign-up says they are not available. The donor can retake the checker to clear it. Banks never see the category.
- **Reminder:** a daily cron (`/api/cron/eligibility-reminders`, 03:00 UTC) sends one email and one in-app notice on the date they can donate again. It does not depend on consent.
- **Stored:** one small record per donor with only the result, category, eligible-from date and check time. The answers are never stored.
- A bank can still record a real donation for a donor who has a self-declared deferral. The bank's doctor decides on the day.

## Files

- Rules: `lib/eligibilityRules.js` (pure, shared by the browser and the server), `lib/eligibilityRules.selfcheck.js`.
- Server: `lib/eligibilityService.js`, `lib/eligibilityReminders.js`, `models/EligibilityCheck.js`, `app/api/eligibility/route.js`, `app/api/eligibility/config/route.js`, `app/api/cron/eligibility-reminders/route.js`, `vercel.json`.
- Screens: `components/EligibilityCheck.jsx`, `app/eligibility/page.js`, the donor dashboard tab and the navbar.
- Changed existing code: `lib/donorEligibility.js` (permanent case), `lib/donations.js` (the cooldown check at recording looks only at the post-donation gap), `models/Doner.js` (`permanently_deferred`), `app/api/donors/route.js` (hides permanent donors), `app/api/drives/participate/route.js`, `lib/featureFlags.js`, `package.json` (`check:eligibility`).

## How it was checked

- Self-checks: `npm run check:eligibility` (also `check:audit`, `check:consent`, `check:exchange`) pass. The rules check was written first and failed, then passed.
- ESLint clean. A build of a scratch copy compiles and lists the new routes.
- End-to-end on a throwaway database: 9 checks, all pass (see the task record for the list).
- Browser, signed out: filled and submitted the form and read the network log. No request carried an answer.
- **Not tested:** the signed-in donor screens in a browser, a real login against `POST /api/eligibility` over HTTP, and email delivery.

## Before launch

1. **Verify every deferral period against the NBTC donor-selection table.** They are my draft and each is flagged `verify` in `PERIODS`.
2. Have a doctor or blood-bank lead read the question wording and the "permanent" list.
3. The wording is English only for now.
4. Try the screens in a browser with the flag on, signed out and as a donor.

## Smaller notes

- Date answers older than 5 years are accepted and simply have no effect.
- `critical-settings` can lower `next_eligible_at` once, when gender is first set on a donor who has donated. It is rare and left as is.
