# Plan: Near-expiry exchange (feature 6)

Source: `Docs/BloodBond feature flows and build guide.md`, point 6, with point 4 (transfer rules) and point 15 (temperature, pilot level).
Status: **plan only, no code written.**

## Goal

Units about to expire at one blood bank get used by another bank, a hospital, or a family, instead of being discarded.

## Decisions

| Topic | Decision |
|---|---|
| Unit type | One type only (simple whole blood units). No component field. Transport range 2–10°C |
| Who lists | Blood banks |
| Who requests and receives | Blood banks and hospitals, directly |
| Verification | All banks and hospitals are treated as verified. Verification itself is **not** built here |
| Forms | No licence fields. Sender and receiver details come from the selected records |
| Receiver stock | Units are added when the receiver confirms receipt |
| Authority report | Email the forms to the State Blood Transfusion Council (SBTC) if an address is set, else a manual "Mark as sent". Interstate also goes to the National Blood Transfusion Council (NBTC) |
| Expiry window | Alert at 7 days; no listing or approval under 24 hours |
| Family matching | Same ABO group and Rh only |
| Temperature | Times, box thermometer photos, indicator label photo. No sensors |

## Before launch (not part of the build)

1. **Real verification.** Today any signed-in user can pick the hospital or blood bank role (`app/api/users/role/route.js`).
2. **Profile editing.** `PUT /api/bloodbanks` and `PUT /api/hospitals` have no login check, so anyone could change the name or address printed on a form.
3. **Hospital storage permission.** Verification must confirm each receiving hospital may store blood.
4. **NBTC conditions.** Confirm the full 2015 conditions, official form layouts, whether the SBTC accepts email, and any reporting deadline.
5. **Matching rule.** A blood bank doctor confirms the same-group, same-Rh rule.

## Flow

```
Lot within 7 days -> alert bank -> bank lists it
 -> receiver requests -> sender approves (bag numbers) -> units held
 -> sender marks Packed, Picked up (photo)
 -> receiver marks Received (photos, count) -> receiver stock increases
 -> SBTC report emailed or marked sent
```

| Status | Who moves it | Stock effect |
|---|---|---|
| `requested` | Receiver | None |
| `approved` | Sender | Units leave the sender's available stock and are held on the transfer |
| `packed`, `in_transit` | Sender | None |
| `received` | Receiver | Received count added to receiver stock |
| `declined` | Sender, from `requested` | None |
| `cancelled` | Either, before pickup | Held units return to the sender's lot |
| `refused` | Receiver, on arrival | Nothing added. Sender then picks "return to stock" or "discard" |

Holding units at approval means the existing request, Telegram and inventory flows cannot issue them, with no change to those flows.

## Data model

### New

**`models/ExchangeListing.js`**: `bloodbank_id` (BloodBank), `lot_id` (BloodInventory), `blood_type`, `units_listed`, `units_remaining`, `expiry_date`, `status` (open, closed, withdrawn, expired). One open listing per lot (partial unique index). A listing holds no stock.

**`models/BloodTransfer.js`**
- Parties: `from_bank_id` (BloodBank), `to_role`, `to_user_id` (User), `from_details` and `to_details` (name, address, contact, copied at approval so old forms never change).
- Units: `listing_id`, `lot_id`, `blood_type`, `expiry_date`, `units_requested`, `units_approved`, `units_received`, `bag_numbers[]` (count equals `units_approved`).
- Progress: `status`, `history[]` (status, user, time, note), `interstate`.
- Temperature: `indicator_result` (pass, fail).
- Report: `status` (pending, emailed, marked_sent, failed), `at`, `by`, `error`.

**`models/TransferPhoto.js`**: `transfer_id`, `kind` (pickup_thermometer, receipt_thermometer, indicator_label), `image`, `mime`. Max 1 MB, type checked from file bytes, as in `app/api/emergency/slip/route.js`.

### Changed

| Model | Added fields |
|---|---|
| `BloodInventory` | `source` (own, transfer; default own), `transfer_id`, `expiry_alerted_at` |
| `HospitalInventory` | `source`, `transfer_id` |

Existing documents need no migration. `transfer_id` is unique where set, so one transfer can create only one lot.

**Only one hop:** a lot with `source: "transfer"` can never be listed.

All ids: banks by `BloodBank._id`, hospitals by `User._id`, matching how their stock is stored today.

## API

All routes use `authenticateRole` from `lib/roleAuth.js` and check that the caller owns the record.

| Route | Methods | Access |
|---|---|---|
| `app/api/exchange/listings/route.js` | GET, POST, PATCH (withdraw) | Read: bank and hospital. Write: owning bank |
| `app/api/exchange/transfers/route.js` | GET (mine), POST (request) | Bank, hospital |
| `app/api/exchange/transfers/[id]/route.js` | GET, PATCH (action) | The two parties only |
| `app/api/exchange/transfers/[id]/photos/route.js` | GET, POST | The two parties only |
| `app/api/exchange/transfers/[id]/report/route.js` | POST (send, retry, mark sent) | The two parties only |
| `app/api/cron/near-expiry/route.js` | GET, POST | `CRON_SECRET`, same check as `purge-emergency-data` |

## Safety rules for stock

- Every status change is a conditional update (`{_id, status: expected}`), so a double tap does nothing.
- Holding units uses `$inc` guarded by `units_available: { $gte: n }`.
- Receipt claims `received` first, then upserts the lot by unique `transfer_id` and sets `stocked`. Sending "received" again finishes an interrupted receipt and cannot add twice.
- The received lot keeps the original `expiry_date`.
- Bank writes call `syncUnitsReportedFromInventory`, `enqueueInventoryNudge` and add an `InventoryLog` row. Hospital writes add a `HospitalInventoryLog` row (`received`).
- **Hospital merge fix needed:** `app/api/hospital-requests/respond/route.js` adds units to the first lot of the same group. It must skip lots with `source: "transfer"`, or units would take the wrong expiry date.

## Screens

| Path | Content |
|---|---|
| `app/exchange/page.js` | Bank: expiring lots with one-tap "List", my listings, incoming and outgoing. Hospital: open listings with distance, my requests |
| `app/exchange/[id]/page.js` | Timeline, next action, bag numbers, photos, report status |
| `app/exchange/[id]/forms/page.js` | Printable request and issue forms |
| `components/navbar.jsx` | "Exchange" link for bank and hospital roles |

Listings sort by soonest expiry, then distance.

## Tasks

### Phase 1: bank and hospital exchange

| # | Task | Agent | Depends on | Done when |
|---|---|---|---|---|
| 1 | Pure rules (status moves, expiry window, one hop, matching) in `lib/exchange.js`, with `lib/exchange.selfcheck.js` and `check:exchange` script | test-engineer | none | Selfcheck written first, fails, then passes |
| 2 | Models and new fields; flag `FEATURE_NEAR_EXPIRY_EXCHANGE` (default off) | database-architect | 1 | Indexes created; existing stock still loads |
| 3 | Listing API | backend-specialist | 2 | Cannot list another bank's lot, a transferred lot, or one under 24 hours |
| 4 | Transfer API and stock movements | backend-specialist | 3 | Every row of the status table gives the stated stock effect |
| 5 | Hospital merge fix | backend-specialist | 2 | A hospital request never adds to a transferred lot |
| 6 | Screens and navbar | frontend-specialist | 4 | A bank and a hospital each complete a transfer in the UI |

### Phase 2: temperature, forms, report, alerts

| # | Task | Agent | Depends on | Done when |
|---|---|---|---|---|
| 7 | Photo upload and indicator result | backend-specialist | 4 | Pickup and receipt require a photo; a failed indicator warns before receipt |
| 8 | Printable forms | frontend-specialist | 4 | Filled from stored details; prints on A4 |
| 9 | Report email (forms in the HTML body, `lib/mailer.js` unchanged), retry, mark sent; `SBTC_EMAIL`, `NBTC_EMAIL` | backend-specialist | 8 | All four report statuses reachable; a failure never blocks the transfer |
| 10 | Expiry cron: alert each lot once, expire old listings, dashboard and Telegram message with a link; add to `vercel.json` | backend-specialist | 3 | A second run sends nothing new |

### Phase 3: families

| # | Task | Agent | Depends on | Done when |
|---|---|---|---|---|
| 11 | In `nearby-bloodbanks` and `app/emergency/page.js`, mark and rank higher the banks with same-group listed units. The family sends a normal request to that bank | backend + frontend | 3 | No unit counts or bag numbers of other parties are exposed |
| 12 | When a bank accepts a request, draw from the soonest-expiring lots first | backend-specialist | 11 | Accepting uses the expiring lot, across several lots if needed |

Task 12 **changes existing behaviour** in `app/api/requests/route.js`, which today checks a single lot. Without it, a family may be sent to expiring units that are then not the ones issued. Skip it if existing flows must stay untouched.

## Risks

| Risk | Handling |
|---|---|
| Existing routes write stock as read-then-save, so a simultaneous issue could overwrite a hold | Rare. The exchange side is atomic; hardening old routes is separate work |
| Expired lots still count in stock totals today | Exchange queries filter by expiry; other screens are unchanged |
| Cached Mongoose models ignore new fields on hot reload | Restart the dev server after task 2 |
| Held units expire while a transfer is stuck | Cron flags it; sender cancels and discards |

## Out of scope

Component types, sensors and GPS, courier accounts, demand forecasting, the monthly wastage report, and account verification.

## Phase X: verification

- [ ] `npm run check:exchange`, `check:freshness`, `check:donations`, `check:emergency`
- [ ] `npm run lint` and `npm run build`
- [ ] Bank to bank: list, request, approve, pick up, receive; totals match on both sides
- [ ] Bank to hospital: same, lot appears with original expiry and a log entry
- [ ] Double tap on approve and receive changes stock once
- [ ] Cancel returns units; refused adds nothing to the receiver
- [ ] Short delivery adds only the received count
- [ ] A transferred lot cannot be listed again
- [ ] A third party gets 403 on transfer, photos and forms
- [ ] With the flag off, the app behaves as before
- [ ] Security review of the new routes
