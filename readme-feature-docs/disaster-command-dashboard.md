# Disaster Command Dashboard (feature 10 — BETA)

> **Status: BETA Feature** — off by default. Switch it on with `FEATURE_DISASTER_COMMAND=true` and set `DISASTER_BETA_AUTH_KEY` in `.env.local`. Central control access at `/disaster` is locked behind a 3-check beta gate until a dedicated production `disaster_officer` role is enabled.

## What it does

- **One shared emergency screen (`/disaster`):** Connects central control, hospitals, and blood banks during mass-casualty events (accidents, floods, or outbreaks) on a single **Leaflet + OpenStreetMap** map showing **demand** (hospital batch requests), **supply** (unexpired stock at nearby banks), and **movement** (dispatches tracked by bag number).
- **3-Check Beta Gate (Central Control):** Every `/api/disaster/*` control endpoint fails closed unless the user passes all 3 checks at `/disaster`:
  1. **Identity:** exact beta username (`DISASTER_BETA_USERNAME`) + whitelisted email (`DISASTER_BETA_EMAILS`).
  2. **Email OTP:** 6-digit code sent via existing `lib/mailer.js`, stored HMAC-hashed in MongoDB with TTL auto-expiry (`10 min`), `60s` resend cooldown, and `5` max attempts.
  3. **Dedicated Auth Key:** constant-time comparison (`crypto.timingSafeEqual`) against `DISASTER_BETA_AUTH_KEY` (never hardcoded; fails closed if missing).
  Passing all 3 deletes the OTP and issues a signed HttpOnly cookie (`bb_disaster_beta`, expires in `2h`).
- **Location without raw coordinates:** Both **Trigger Disaster Mode** and **Log Hospital Batch Demand** accept a **Google Maps link** (auto-extracts coordinates from full URLs like `/@lat,lng` or `?q=lat,lng`, or plain `lat, lng`) or a one-click **Use My Location** GPS button, with clear labels on every field.
- **Fast batch demand & triage scoring:** Hospitals submit one form per batch (e.g., `8 O+ RBC, 4 O− RBC, 6 FFP, within 1 hour`) rather than one per patient. Each batch gets a server-computed `priority_score` based on urgency (`now`, `within_1h`, `within_6h`), component weight, rare-group bonus (`O−`: `+30`, other negatives: `+15`), and patient count. Uses a sparse-unique `client_request_id` so retries never duplicate.
- **Greedy nearest-surplus allocation (safety-floor protected):** Clicking **Suggest Allocation** matches highest-priority requests to the **nearest banks first**, without ever dipping any bank below its safety reserve (`4` units common, `2` units rare by default; overridable via `BloodBank.safety_stock`). Any shortfall is flagged immediately as an unmet gap.
- **Live updates without Socket.IO:** `/disaster` receives real-time snapshots every `4s` over **Server-Sent Events (SSE)** (`GET /api/disaster/events/[id]/stream`), compatible with Next.js standalone/Vercel deployments.
- **Hospital & Blood Bank Responder UI (`/disaster/respond`):** Logged-in `hospital` and `bloodbank_admin` accounts inside an active disaster's radius automatically see a persistent **red banner** in the navbar (`components/DisasterBanner.jsx`, polling every `15s`) linking to `/disaster/respond`:
  - **Hospitals** can submit batch demands using their saved profile coordinates and click **Confirm Delivered** on incoming dispatches.
  - **Blood Banks** see outgoing allocations assigned *only* to their bank, enter **bag numbers** and click **Dispatch**, and approve **donor call waves** for their bank.
- **Targeted donor call waves & arrival tracking:** When total usable `O−` stock drops below `4` units **or any blood group has an unmet demand gap**, clicking **Suggest Allocation** automatically creates a `"suggested"` donor wave anchored to the lowest-stock bank for that group. Nothing is sent automatically—once the bank (or central control) clicks **Approve & Notify**, eligible nearby donors (within `25 km`, not permanently deferred, max `50`) receive:
  - An `InAppNotification` alert, **and**
  - A red **CRITICAL** card inside their Donor Dashboard **`Incoming Requests`** tab (`app/api/donors/incoming-requests/route.js`).
  Wave cards show notified donors' **display names** (no phone/email). On `/disaster/respond`, **hospitals** mark each donor **`Arrived`**, **`Donated`**, or **`No Show`**—locking to **`✓ Donated (Bank Notified)`** once donated—and automatically notifying the sending **blood bank** (shown live in the bank's **Notifications (Donor Wave Updates)** panel on `/disaster/respond`).
- **Live wave-donation accounting:** Donors marked **`donated`** are counted per blood group (`countWaveDonations`), visibly reducing **`Demand Remaining`**, **Triage Queue** & **Your Submitted Batches** cards, and unmet gaps (labeled *pending screening*—not silently mixed into ready-to-issue `BloodInventory` lots), and stopping duplicate wave suggestions once a gap is covered.
- **Close-out & SBTC report:** Clicking **End Event** closes Disaster Mode, freezes a `close_out_report` (total requested vs. delivered, **wave donations** with per-group breakdown, fulfillment %, average request-to-delivery minutes, unmet gaps, linked `BloodTransfer` IDs), and provides a one-click **Download CSV** export including the `Wave Donations (pending screening)` row.
- **Post-disaster replenishment:** Individual 1-to-1 replacement donors are **not** tied to trauma patients during a disaster. Immediate care uses pooled safe stock, urgent gaps use donor waves, and recovery camps reuse BloodBond's existing **Donation Drives** feature (`/api/drives`).

## Environment Variables

```env
FEATURE_DISASTER_COMMAND=true
DISASTER_BETA_AUTH_KEY=<your-strong-secret-key>

# Optional overrides:
# DISASTER_BETA_USERNAME=bb-beta-1
# DISASTER_BETA_EMAILS=23it116@charusat.edu.in,23it114@charusat.edu.in

# Reuses existing SMTP_USER, SMTP_PASS, NEXTAUTH_SECRET, and MONGODB_URI
```

## Decisions

| Topic | Decision |
|---|---|
| Map & geospatial | Leaflet + OpenStreetMap tiles (free/open source); Haversine distance on `BloodBank`/`HospitalProfile` + existing `2dsphere` index on `Donor.current_location` |
| Realtime transport | SSE (`4s` snapshot stream) on `/disaster` and `5s` polling on `/disaster/respond` — avoids requiring a custom Socket.IO server |
| Safety stock floor | Fixed default per blood group per bank (`4` common / `2` rare), overridable via `BloodBank.safety_stock` (matches `HospitalInventory.minimum_stock_level` pattern) |
| Allocation algorithm | Pure JS greedy nearest-surplus rule inside `lib/disaster.js` (isolated so OR-Tools min-cost flow can replace it later) |
| Donor replenishment | Targeted donor waves during the event + existing Donation Drives afterwards (no duplicate drive system) |
| Beta access | 3-check gate (username + whitelisted email + email OTP + auth key) until `disaster_officer` role is rolled out |

## Files

- **Rules, auth & checks:** `lib/disaster.js` (pure, zero imports), `lib/disaster.selfcheck.js`, `lib/disasterBetaGate.js` (pure, zero imports), `lib/disasterBetaGate.selfcheck.js`, `lib/disasterAuth.js`, `lib/disasterService.js`, `lib/featureFlags.js` (`disasterCommandEnabled`), `package.json` (`check:disaster`, `check:disaster-beta`).
- **Models:**
  - Extended: `models/BloodInventory.js` (`component` enum adds `rbc`, `ffp`), `models/BloodBank.js` (optional `safety_stock` Map).
  - New: `models/DisasterBetaOtp.js`, `models/DisasterEvent.js`, `models/DisasterRequest.js`, `models/DisasterAllocation.js`, `models/DisasterDonorWave.js`.
- **Beta Gate APIs:** `app/api/disaster/beta/session/route.js`, `app/api/disaster/beta/request-otp/route.js`, `app/api/disaster/beta/verify/route.js`, `app/api/disaster/beta/logout/route.js`.
- **Central Control APIs (beta-gated):** `app/api/disaster/events/route.js`, `app/api/disaster/events/[id]/route.js`, `app/api/disaster/events/[id]/close/route.js`, `app/api/disaster/events/[id]/stream/route.js`, `app/api/disaster/requests/route.js`, `app/api/disaster/allocations/suggest/route.js`, `app/api/disaster/allocations/[id]/action/route.js`, `app/api/disaster/donor-waves/[id]/approve/route.js`.
- **Hospital & Blood Bank APIs (role-scoped via `authenticateRole`):** `app/api/disaster/active/route.js` (also returns bank wave `notifications` and hospital `sent` `donorWaves`), `app/api/disaster/respond/request/route.js`, `app/api/disaster/respond/allocation/[id]/route.js`, `app/api/disaster/respond/donor-wave/[id]/route.js`, `app/api/disaster/respond/donor-wave/[id]/status/route.js`.
- **Donor integration:** `app/api/donors/incoming-requests/route.js` (surfaces sent Disaster Mode donor waves inside the donor's **Incoming Requests** tab).
- **Screens & components:** `app/disaster/page.js`, `app/disaster/respond/page.js`, `components/disaster/DisasterConsole.jsx`, `components/disaster/DisasterMap.jsx`, `components/DisasterBanner.jsx`, `components/navbar.jsx`.

## Example Flow to Test (End-to-End)

### Reference Scenario: Bus Accident Near Kochi (40 Injured, 50 km Radius)

Assume 3 banks within `50 km` (default safety floor: `4` for `O+`, `2` for `O−`):

| Bank | Distance | `O+` RBC (Usable) | `O−` RBC (Usable) | `FFP` (Usable) |
|---|---|---|---|---|
| Ernakulam General | `4 km` | `9` (`5`) | `3` (`1`) | `6` (`2`–`4`*) |
| Aluva Regional | `18 km` | `10` (`6`) | `4` (`2`) | `8` (`4`–`6`*) |
| Kottayam Medical | `46 km` | `14` (`10`) | `2` (`0` — at floor) | `5` (`1`–`3`*) |

### 3-Tab Live Walkthrough (Adapt Numbers to Your DB Stock)

1. **Tab 1 — Central Control (`/disaster`):**
   - Pass all **3 beta checks**: enter `bb-beta-1` + whitelisted email → **Send Email OTP** → enter 6-digit OTP + `DISASTER_BETA_AUTH_KEY` → **Verify All 3 Checks & Enter Dashboard**.
   - Click **+ New Event**, enter a title (e.g., `Bus accident near Kochi`), paste a **Google Maps link** (or click **Use My Location**), set radius to **`50 km`**, estimated injured **`40`**, and click **Activate Disaster Mode**.
   - *Verify:* Top bar turns red with `LIVE SSE`, Leaflet map draws the `50 km` ring, and all registered banks within `50 km` appear as color-coded markers.
2. **Tab 2 — Hospital Account (`/disaster/respond`):**
   - Refresh the app → a **red Disaster Mode banner** appears in the navbar. Click **Open Emergency Console →**.
   - Submit one batch request (e.g., `8 O+ RBC`, `4 O− RBC`, `6 FFP`, urgency `Within 1 hour`, `12` patients). *(Tip: if your existing DB inventory lots use `whole_blood`, pick `WHOLE_BLOOD` in the dropdown to match them.)*
   - *Verify:* Request appears immediately on Tab 1's **Triage Queue** sorted by priority score, and a blue hospital pin appears on the map.
3. **Tab 1 — Central Control (`/disaster`):**
   - Click **Suggest Allocation**.
   - *Verify:* BloodBond proposes nearest-first matches without emptying any bank below its safety floor (e.g., `5 O+` from Bank 1 + `3 O+` from Bank 2), flags unmet gaps in an amber warning bar (e.g., `1 O−`), and suggests a **Donor Call Wave** if usable `O−` is below `4`.
   - Click **Approve** on each suggested allocation.
4. **Tab 3 — Blood Bank Account (`/disaster/respond`):**
   - Refresh → red banner appears → click **Open Emergency Console →**.
   - Under **Outgoing Dispatches Assigned to Your Bank**, enter bag numbers (e.g., `KL-EKM-1041, KL-EKM-1042`) and click **Dispatch**.
   - Under **Donor Call Waves for Your Bank** (if assigned to this bank), click **Approve & Notify Donors**. *(Note: if no eligible `O−` donors exist within `25 km`, status safely shows `SENT · 0 notified`.)*
   - *Verify:* On Tab 1's map, a **blue dashed line** connects the bank to the hospital (click the line to view bag numbers).
5. **Tab 2 — Hospital Account (`/disaster/respond`):**
   - Click **Confirm Delivered** on the incoming dispatch.
   - *Verify:* Tab 1's map line turns **solid green**, and the **Delivered** KPI updates live.
6. **Tab 1 — Central Control (`/disaster`):**
   - Click **End Event** and confirm.
   - *Verify:* Top bar turns gray (`CLOSED`), the **SBTC Close-Out Report** banner displays total moved, fulfillment %, avg request-to-delivery minutes, and unmet gaps, and **Download CSV** saves the spreadsheet.

## Automated Checks

```powershell
npm run check:disaster       # Kochi triage, Haversine, greedy allocator, safety floors, shortages & close-out math
npm run check:disaster-beta  # 3-check gate whitelist, HMAC OTP, timing-safe auth key & signed cookie round-trip
```

## Known Beta Limitations (Future Scope)

- **Verified check:** `models/DisasterDonorWave.js` automatically refreshes its cached Mongoose model during Next.js hot-reload so `donors[]` and `notified_donor_names[]` are never stripped.
- **Inventory deduction not yet wired:** Approving/dispatching a Disaster Allocation does **not** yet subtract from `BloodInventory` (held off intentionally so beta tests don't drain real DB stock) or auto-create `BloodTransfer` records. Next production step: hold on `approve`, deduct FIFO on `dispatch`, restore on `cancel`.
- **Wave bank ownership:** Ensure test `BloodBank` records have a valid `user_id` pointing to an existing `User` account; orphaned bank docs cannot receive or display `InAppNotification` alerts.
- **Production role & audit trail:** Replace the beta cookie with a promoted `disaster_officer` role and append-only `AuditLog` entries for every trigger/approve/dispatch/close action.
- **Shortened Maps URLs:** Full Google Maps URLs (containing `@lat,lng` or `?q=lat,lng`) parse client-side; shortened `maps.app.goo.gl` links require pasting the expanded URL or using **Use My Location**.
- **SMS fallback (point 13):** Donor waves currently send `InAppNotification` only.
- **Offline PWA queue:** Backend `client_request_id` idempotency is already implemented, while the service worker / offline queue UI is deferred.
- **OR-Tools optimizer:** Swappable later inside `suggestAllocations()` for multi-district disasters.
