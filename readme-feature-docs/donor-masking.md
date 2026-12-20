# Feature 7: Donor masking

Branch `feat/donor-masking`, stacked on `feat/eligibility-checker` (which sits on `feat/consent-audit-log`). Merge order: 11, 18, 7.
Switch: `FEATURE_DONOR_MASKING` (default **off**). Built and tested 2026-12-19. Nothing is committed yet.

---

## 1. What this feature does, in plain words

When a blood bank assigns a **replacement donor** to a request, the family or hospital that made the request used to see that donor's **name, email and phone number**. This feature stops that.

1. **Only a blood bank sees the donor's details.** The bank owns the donor pool and needs the number to call.
2. **A family member or hospital sees only this:** "A donor (O+) has confirmed. The blood bank will coordinate." (the donor's blood type, nothing else).
3. **The family can still reach the donor, through BloodBond.** A signed-in requester gets a **Message** box. The text goes to the donor as an in-app notice. No numbers are exchanged, and the box refuses phone numbers, emails and links.
4. **The public tracking page no longer leaks.** `GET /api/requests/track` needs no login (email or request id is enough) and returned the *whole* request: donor details, the requester's name, email and phone, the attendant's contact, the emergency text and GPS. It now returns a short fixed list of fields.
5. **The donor-facing "Who accessed my details" list is removed** (your decision: "there is no need for donor to see that list"). The bank and hospital `/access-log` page stays.

### What it does NOT change

- Banks see everything they saw before, and every bank view is still written to the audit log (fail closed).
- The requester still sees their **own** request details (their name, hospital, units, and so on).
- Alerts, emails and reminders do not depend on this feature or on consent (consent is only for the DPDP privacy records).
- The audit log model (`AuditLog`) is not touched. No new audit action was added.
- Telegram stays for banks and hospitals only.

---

## 2. Decisions you made (and where they show up)

| Your decision | Where it shows up |
|---|---|
| Family never gets donor details; the bank coordinates | `lib/donorMasking.js`: only `bloodbank_admin` sees donor details |
| Family gets a Message button, no numbers | `/api/donor-relay`, the Message box in `ReplacementDonorInfo.jsx` |
| Count and blood type only: "A donor (O+) has confirmed" | `maskRequest` returns `replacement_donor: { confirmed: true, blood_type }` |
| Hospitals are masked like families, banks keep the full view | role check in `viewerSeesDonorDetails` |
| No new audit action | `donor_message_relayed` was dropped; relay messages live in their own table |
| Branch stacked on `feat/eligibility-checker` | branch base |
| Also fix the public tracking route | `trackingView` allow-list, anonymous rate limit |
| Donors do not need the access list | `AccessList`, `GET /api/audit/my-access`, policy clause and notice sentence removed |
| `/access-log` for banks and hospitals stays | `app/access-log`, `AccessLogLink`, `GET /api/audit/org` untouched |

---

## 3. Who sees what

| Viewer | Replacement donor | Their own request details |
|---|---|---|
| Blood bank (`bloodbank_admin`) | Name, email, phone, blood type (and the view is audit-logged) | n/a |
| Family member (`user`) | `A donor (O+) has confirmed` | Yes |
| Hospital | Same masked card | Yes |
| Signed out (public tracking) | Same masked card, no names | No (allow-list only) |
| Any other or unknown role | Masked | n/a |

---

## 4. How it works

### 4.1 The masking rules (`lib/donorMasking.js`, pure, no imports)

- `viewerSeesDonorDetails(role)`: true only for `"bloodbank_admin"`.
- `maskRequest(request, role)`: for anyone else, replaces `replacement_donor_id` with `replacement_donor: { confirmed: true, blood_type }` and removes `replacement_donor_id` and `replacement_contact_request_id`. It does not change the object it is given, and it handles Mongoose documents.
- `maskContactRequest(cr, role)`: same idea for contact requests; `donorId` becomes `{ _id, blood_type }`.
- `trackingView(request)`: a strict **allow-list**. Only these fields leave the public route: `_id, blood_type, units_required, request_type, status, requested_date, fulfilled_date, rejection_reason, replacement_assignment_status, replacement_donor, bloodbank_id` (name, address, contact number only). Anything else, including a field added to the model later, is dropped.
- `emergencyCheckView(request)`: `{ _id, request_type }` for the navbar's emergency check.
- `checkRelayText(raw)`: trims and collapses spaces; accepts 1 to 300 characters; refuses a run of 7 or more digits (also when split by spaces, dashes, dots or brackets), any `@`, and links (`http:`, `https:`, `www.` or a name ending in `.com`, `.in`, `.org`, `.net`, `.co`, `.me`, `.io`, `.info`, `.app`, `.link`).

### 4.2 The request lists

- `GET /api/requests`: for any non-bank role the donor is masked. A masked view writes **no** donor-access audit entry (no donor data was shown); a bank view is still audited exactly as before.
- `GET /api/donor-contact-request` (the "sent" list): for non-banks the donor is populated with blood type only, and the audit call is skipped.

### 4.3 The public tracking route (`GET /api/requests/track`)

- All four branches (by email, by request id, `userOnly`, `checkEmergency`) go through `trackingView` or `emergencyCheckView`.
- **Anonymous lookups are limited to 30 per hour per IP** (`rateLimited`, key `track-request`). The 31st gets 429 with the seconds to wait. Signed-in calls and `checkEmergency` are not limited.
- Callers checked: `app/track-request/page.js` (reads only fields in the allow-list) and `hooks/useEmergencyRequestCheck.js` (reads only `request_type`).

### 4.4 The message relay (`lib/donorRelay.js`, `app/api/donor-relay/route.js`)

- **Who:** roles `user` and `hospital`. Banks do not use it (403). Signed out gets 401.
- **Which request:** the sender must own it (the request's user, hospital, or the emergency requester email), otherwise 404. The request must have an assigned donor (`replacement_assignment_status === "assigned"`), otherwise 409.
- **The text:** `checkRelayText` above; refused text gives 400 and nothing is stored.
- **Limits:** 3 messages per hour and 10 per request. IP limit of 20 an hour on the route as well. The check works by storing the message, then ranking it by its `_id` among that request's messages; a message that ranks beyond the limit is deleted and answered with 429. So even messages sent at the same moment cannot slip past the limit, and the first ones still get through.
- **Delivery:** an `InAppNotification` of type `system` to the donor ("A message about the blood request": "From the patient's side: ..."), and a copy to the bank ("Message sent to the assigned donor"). If delivery fails, the stored message is removed and the sender gets a 500, so a message is never kept as if it had been delivered.
- **Stored in** `DonorRelayMessage`: request, sender, donor, text (max 300), time.
- `GET /api/donor-relay?requestId=...` returns the sender's own messages only (others get 404).
- The route accepts only the keys `requestId` and `text` (an extra key gives 400).
- Messages are **one way**: the donor cannot reply in this version.

### 4.5 The screens (`components/ReplacementDonorInfo.jsx`)

Used on `my-requests`, `requests` and `track-request` in place of the old Name / Email / Phone lines.
- Banks (or flag off): the old lines, unchanged.
- Everyone else: the masked sentence, plus the Message box when the donor is assigned. The box shows "Phone numbers, emails and links are not allowed. The blood bank will coordinate. (n/300)", shows your sent messages, shows a sign-in prompt when signed out, and hides itself if the server says no.
- `hasAssignedDonor(request)` replaces the old truthiness checks on `replacement_donor_id`, so the screens work with the masked shape.

### 4.6 What was removed (donor access list)

- `AccessList` in `components/ConsentPanel.jsx` (Settings now shows only the consent panel).
- `app/api/audit/my-access/route.js`.
- The 15 `access*` strings in English, Hindi and Gujarati (`lib/consentNotices.js`).
- The policy clause promising the list (`lib/policyText.js`, section 3 now says BloodBond "records it in a protected access log").
- The sentence in the consent notice that said each view "is recorded and I can see it": it now says it is recorded in a protected access log. This was found at the end of testing and was not in the plan. Because the notice text changed, `NOTICE_VERSION` went from `2026-12-v1` to `2026-12-v2`, so a donor who consented under v1 will see the "please review" banner.

---

## 5. Files

### New
| File | What it is |
|---|---|
| `lib/donorMasking.js` | Pure rules: who sees what, allow-list, relay text check |
| `lib/donorMasking.selfcheck.js` | Self-check (written first, run red, then green) |
| `lib/donorRelay.js` | Relay rules and delivery |
| `models/DonorRelayMessage.js` | Stored relay messages |
| `app/api/donor-relay/route.js` | Relay API |
| `components/ReplacementDonorInfo.jsx` | Masked card and Message box |
| `donor-masking.md` | This file |

### Edited
| File | Change |
|---|---|
| `lib/featureFlags.js` | `donorMaskingEnabled` |
| `app/api/requests/route.js` | mask for non-banks, audit only when not masked |
| `app/api/requests/track/route.js` | allow-list, anonymous rate limit |
| `app/api/donor-contact-request/route.js` | mask the sent list |
| `app/my-requests/page.js`, `app/requests/page.js`, `app/track-request/page.js` | use `ReplacementDonorInfo` and `hasAssignedDonor` |
| `components/ConsentPanel.jsx`, `lib/consentNotices.js`, `lib/policyText.js` | access list removed, wording and version |
| `package.json` | `check:masking` |
| `consent-audit-log.md` | feature 11 summary corrected (no donor list any more) |

### Deleted
`app/api/audit/my-access/route.js`

---

## 6. How to turn it on and use it

1. In `.env.local` (or Vercel settings) set `FEATURE_DONOR_MASKING=true`. No other setting is needed. (Set `FEATURE_CONSENT=true` too if you want the audit log and the consent screens, as before.)
2. Restart the app. A bank sees no difference. A family member opening *My requests*, *Requests* or *Track request* sees the masked card, and a signed-in one sees the Message box once a donor is assigned.
3. To check from the command line: `npm run check:masking`.
4. To turn it off: remove the setting (or set it to `false`). Everything returns to the old behaviour, and `/api/donor-relay` answers 404.

---

## 7. What was tested

- `npm run check:masking` (role matrix, every donor field removed, allow-list keys exactly, no leakage of requester, attendant, emergency, GPS or an unknown extra field, relay text cases). Also still passing: `check:consent`, `check:audit`, `check:eligibility`, `check:exchange`.
- ESLint on `app lib models`: clean. Production build compiles (`/api/donor-relay` listed, `/api/audit/my-access` gone).
- **End to end on a throwaway MongoDB, calling the real routes with a minted login (8 checks):**
  1. All four tracking branches, signed out: only allow-listed fields, no donor, requester, attendant, emergency or GPS data.
  2. 30 anonymous lookups pass, the 31st is refused (429); signed-in and other IPs are not limited.
  3. Family and hospital get the masked donor and keep their own details, no audit entry; the bank gets full details and the audit entry; the audit chain still verifies; `GET /api/audit/org` still works.
  4. Flag off: old responses, relay answers 404.
  5. Relay refuses: signed out (401), bank (403), non-owner (404), no donor (409), bad id, phone numbers (also spaced), emails, links, empty, too long, extra key. Nothing is stored or delivered for a refused message.
  6. Relay delivers: stored with sender, donor and request; donor and bank get a notice; no contact details anywhere; other users cannot read the thread; a hospital owner can send.
  7. Limits: 4th message in an hour refused (429); 11th on a request refused; a burst of 6 at once lets exactly 3 through.
  8. `my-access` route no longer exists.
- **Browser (production build against the throwaway database):** the public tracking page shows the masked card with no names; as a signed-in requester a phone number is refused with a clear message and a clean message is sent and listed; as the donor the message shows in Notifications and Settings has no access list; `/api/audit/my-access` returns 404; `/privacy` shows the new wording in English, Hindi and Gujarati.

### Not tested

- `GET /api/donor-contact-request`: it uses `getServerSession`, which cannot run outside Next. Only the mask function and the build cover it.
- The consent notice wording change (and the version bump) was made after the browser run; the consent self-check passes, but the screen was not looked at again.
- Real email, real login through the sign-in page, and the app on a phone.

---

## 8. Limits and things to decide

1. **Email lookup is still open.** Anyone who knows an email can still see "this email has a request for blood type X at bank Y" and its status on the public page. Closing it fully needs a login or an emailed code; not done because emergency requesters often have no account. Say if you want it.
2. **Messages are one way.** The donor cannot reply. A reply with preset answers could come later.
3. **Number-like text in words** ("nine eight seven...") is not caught by the text check.
4. **Any signed-in user can POST `/api/donor-contact-request`** (no role check). Left alone: once masking is on, only banks can see donor ids.
5. **Hindi and Gujarati wording** needs a native-speaker review, and the policy and consent text need legal review. Whether donors should be able to see who viewed their data is a legal question under the DPDP rules; this is not legal advice.
6. Open items from earlier features still stand: verify the draft NBTC deferral periods (feature 18); set `GRIEVANCE_EMAIL` (feature 11).

---

## 9. Rollback

Switch `FEATURE_DONOR_MASKING` off, or `git revert` the commit. The `donorrelaymessages` collection can stay unused. The audit log is not changed. Note that removing the donor access list is **not** behind the switch: to bring it back, revert the commit.
