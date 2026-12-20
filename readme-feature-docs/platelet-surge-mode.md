# Platelet surge mode (feature 8)

Switch it on with `FEATURE_PLATELET_SURGE=true` (off by default). Optional seasonal prompt flag: `PLATELET_SEASON_PROMPT_ACTIVE=true`.

## What it does

- **Hospital-confirmed first:** Families cannot trigger SDP apheresis waves directly. Hospitals place `RDP` or `SDP` requests with a mandatory **doctor's written order** confirmation (`doctor_order_confirmed: true`) and **needed-by** timestamp (`needed_by`). A calm clinical banner reassures users: *"A low count alone doesn't always need a transfusion; your doctor will decide."*
- **Rh-negative warning:** Selecting an Rh-negative blood type for a female patient of child-bearing age (12–50) shows a reminder that Rh-negative platelets or an anti-D injection is needed.
- **Stock check first (10 km):** On `POST /api/hospital-requests` for `rdp`/`sdp`, BloodBond checks unexpired matching lots within 10 km (and counts nearby RDP lots when SDP is requested). If short, it matches the nearest apheresis-capable centre with a free slot and kits in stock.
- **Blood-bank-controlled donor waves:** Only `bloodbank_admin` accounts can trigger **Alert Next Wave (6)** (from `/platelets`), with an inline configurable **Radius (km)** input (`1–100`, defaulting to the centre's `apheresis_donor_radius_km`). Hospitals see live status updates only (read-only).
- **NBTC 2017 apheresis filter:** Alerts only `apheresis_ready` same-group donors who are not permanently deferred, aged 18–60, ≥50 kg, Hb ≥12.5 g/dL (when recorded), no recent aspirin/interfering meds, ≥48h since last apheresis (≤2/week, ≤24/year), and ≥28 days since last whole-blood donation. When `0` donors are alerted, the API returns an aggregated skip-reason breakdown.
- **Atomic first-Yes vs 24h standby:** Accepting an SDP alert atomically locks `HospitalRequest.assigned_donor_id`. The first donor becomes `accepted`; any subsequent donor who clicks Accept becomes `standby` for 24 hours (`standby_until`) and gets a thank-you notification.
- **Pre-checks & separate cooldowns:** Recording an SDP donation enforces NBTC 2017 rules, saves platelet count / Hb / meds pre-checks, decrements one apheresis kit and slot, sets `donor.last_apheresis_at` (without overwriting whole-blood `next_eligible_at`), and defaults inventory expiry to +5 days with `Store at 20–24°C with gentle agitation`.
- **₹11,000 SDP cap:** Enforced server-side both when saving centre readiness (`PATCH /api/inventory`) and when issuing an SDP unit (`POST /api/hospital-requests/respond`).
- **Auto-remove at 0 units:** Depleted `BloodInventory` lots (`units_available <= 0`) and `HospitalInventory` lots (`units_available <= 0 && units_reserved <= 0`) are removed automatically.
- **Dedicated tracker & masked family tracking:** `/platelets` (linked in the navbar for both Hospitals and Blood Banks) tracks the 5-step lifecycle, wave counts, and alert table (donor details masked for hospitals when `FEATURE_DONOR_MASKING=true`). `/track-request` also falls back to `HospitalRequest` on ID lookup, routing through the `trackingView()` allow-list.
- **Seasonal prompt cron:** `GET /api/cron/platelet-season` notifies apheresis-capable banks (*"Build your platelet donor list"*) when `PLATELET_SEASON_PROMPT_ACTIVE=true` (or `?force=true`).

## Decisions

| Topic | Decision |
|---|---|
| Wave 1 donor radius | Configurable per centre (`BloodBank.apheresis_donor_radius_km`, default `15 km`), with inline override (`1–100 km`) on `/platelets` |
| Seasonal prompt trigger | Flag-based check (`PLATELET_SEASON_PROMPT_ACTIVE=true` / `?force=true`), no ML forecast or hardcoded month check |
| Donor notifications | Reuses existing `mailer.js` / `ScheduledEmail` and `InAppNotification` |
| Public `/emergency` SDP | Not allowed — platelets require a hospital-confirmed doctor's order first |
| Who triggers waves | `bloodbank_admin` only; hospitals get read-only live updates on `/platelets` |

## Files

- **Rules & checks:** `lib/platelets.js` (pure, zero imports), `lib/platelets.selfcheck.js`, `lib/featureFlags.js` (`plateletSurgeEnabled`), `package.json` (`check:platelets`).
- **Models (additive fields, no new collections):** `models/BloodBank.js`, `models/BloodInventory.js`, `models/Doner.js`, `models/Donation.js`, `models/HospitalRequest.js`, `models/BloodRequest.js`, `models/DonorContactRequest.js`.
- **New APIs:** `app/api/platelets/match-centre/route.js`, `app/api/platelets/alert-wave/route.js`, `app/api/platelets/status/route.js`, `app/api/cron/platelet-season/route.js`.
- **Updated APIs & services:** `lib/donations.js`, `lib/donorMasking.js`, `lib/donorMasking.selfcheck.js`, `app/api/inventory/route.js`, `app/api/hospital-inventory/route.js`, `app/api/hospital-requests/route.js`, `app/api/hospital-requests/respond/route.js`, `app/api/donor-contact-request/route.js`, `app/api/donor-contact-request/respond/route.js`, `app/api/donors/route.js`, `app/api/donations/route.js`, `app/api/requests/track/route.js`.
- **Screens & nav:** `app/platelets/page.js` (new), `app/inventory/page.js`, `app/donors/page.js`, `app/hospital-requests/page.js`, `app/hospital-request-acceptance/page.js`, `app/donor-requests/page.js`, `app/track-request/page.js`, `components/navbar.jsx`.

## Verification Checklist (Reproduced & Signed Off)

All 7 walkthrough steps were reproduced and confirmed working end-to-end:

### Automated Checks
- [x] `npm run check:platelets` — NBTC 2017 boundaries (age, weight, Hb, meds, 48h, 2/wk, 24/yr, 28d post-WB), ₹11,000 cap, Rh warning, +5d expiry, haversine distance
- [x] `npm run check:donations` — whole-blood cooldown rules unaffected
- [x] `node --experimental-default-type=module lib/donorMasking.selfcheck.js` — `trackingView()` allow-list updated & verified with zero PII leaks
- [x] `npm run check:freshness` — stock freshness check unaffected
- [x] `npm run build` — compiled, linted, and built cleanly (exit code `0`) after initial implementation
- [x] `npx eslint` — clean (exit code `0`) on all follow-up files (`/platelets`, `alert-wave`, `status`, `donor-contact-request`, `inventory`, `hospital-inventory`, `hospital-requests`, `hospital-requests/respond`, `requests/track`)

### Step 0 — Feature Flags
- [x] `FEATURE_PLATELET_SURGE=true` and `PLATELET_SEASON_PROMPT_ACTIVE=true` enabled in `.env.local`

### Step 1 — Blood Bank Setup (`/inventory`)
- [x] Enabled **Apheresis machine**, set **Free Slots**, **Kits in Stock**, configurable **Donor Alert Radius (km)**, and **SDP Charge** (`<= ₹11,000`)
- [x] Confirmed charge `> ₹11,000` is rejected server-side
- [x] Added **B+ RDP** units with auto +5-day expiry, **RDP** badge, and `20–24°C with gentle agitation` storage note

### Step 2 — Tag Apheresis-Ready Donors (`/donors`)
- [x] Tagged **B+** donors via **Mark Apheresis-Ready (Screened)**
- [x] Verified **Apheresis-Ready Only (SDP)** filter narrows the list properly

### Step 3 — Hospital Places SDP Request (`/hospital-requests`)
- [x] Selected **B+**, **SDP**, confirmed calm clinical banner appears
- [x] Verified submission is blocked without **Doctor's written order/prescription confirmed**
- [x] Submitted confirmed request with `needed_by`, verified 10 km stock check detects shortage and matches apheresis-ready centre
- [x] Verified Rh-negative female anti-D warning logic
- [x] Removed wave-alert button from hospital view; hospital sees **Track Status** link only

### Step 4 — Donor Waves, First-Yes & Standby (`/platelets` & `/donor-requests`)
- [x] Confirmed NBTC 2017 correctly blocked donors with whole-blood donations `< 28` days old
- [x] Confirmed aggregated skip-reason toast displays full breakdown (radius + 28d rule)
- [x] Confirmed inline **Radius (km)** override on `/platelets` works for blood banks only
- [x] Backdated 2 B+ test donors' whole-blood `Donation` docs to `2026-08-22` and alerted Wave 1
- [x] Verified **`SDP · 60–90 min`** badge and pre-check reminder appear on `/donor-requests`
- [x] Donor 1 clicked **Accept** → status `accepted`, locked `assigned_donor_id`
- [x] Donor 2 clicked **Accept** → status `standby`, shown as **`Standby (24h)`** on `/donor-requests` (after adding `standby` to `GET ?type=received`)

### Step 5 — Record SDP Donation with Pre-Checks (`/donors`)
- [x] Recorded SDP donation with platelet count, Hb (`>= 12.5`), and no-aspirin meds check
- [x] Verified `apheresis_kits_available` and `apheresis_slots_free` decremented atomically
- [x] Verified `donor.last_apheresis_at` updated without overwriting whole-blood `next_eligible_at`

### Step 6 — Issue Unit, Auto-Delete at 0 & Family Tracking (`/platelets` & `/track-request`)
- [x] Issued SDP unit from `/platelets` within the ₹11,000 cap, setting `20–24°C` transport note and `issued_at`
- [x] Confirmed depleted `BloodInventory` / `HospitalInventory` lots reaching `0` are removed automatically
- [x] Confirmed `/track-request` finds `HospitalRequest` platelet IDs via fallback lookup and shows masked details (`SDP`/`RDP`, `needed_by`, `20–24°C`, charge, `Issued`)

### Step 7 — Seasonal Prompt Cron (`/api/cron/platelet-season`)
- [x] Reproduced seasonal prompt trigger with `?force=true` / `PLATELET_SEASON_PROMPT_ACTIVE=true` for apheresis-capable blood banks

## Before launch

1. **Real hospital & blood bank verification:** Confirm only licensed apheresis centres can toggle `has_apheresis_machine` and set `sdp_charge_inr`.
2. **Audit existing `BloodRequest` vs `HospitalRequest` bank IDs:** Some legacy `PUT /api/hospital-requests` paths store `User._id` as `bloodbank_id`; new platelet code resolves both via `$or: [{ _id }, { user_id }]`.
3. **Production build check:** Stop the running dev server before running `npm run build` so `.next` is not locked on Windows.
4. **Reset/clean test data:** Re-check the 2 backdated test donors (`68bbe6a0bfa633823ba4524c`, `69d09c9215641c17a14c94a1`) if you use the same DB beyond local testing.

## Smaller notes

- `app/api/exchange/**` and `lib/lotEdits.js` were intentionally left untouched so transfer-cancellation rollbacks keep their lot document; `GET /api/inventory` cleans up any `0`-unit leftovers automatically.
- `app/api/donors/route.js` keeps donors with `[0, 0]` coordinates eligible for wave alerts so seeded dev accounts without GPS still work.
- On Node 20, run `donorMasking.selfcheck.js` with `node --experimental-default-type=module lib/donorMasking.selfcheck.js`.
