import BloodInventory from "@/models/BloodInventory.js";
import ExchangeListing from "@/models/ExchangeListing.js";
import { exchangeRoute, ExchangeError, requireId } from "@/lib/exchangeService.js";
import { listingBlock, minUsableExpiry, parseUnits, ALERT_DAYS } from "@/lib/exchange.js";

function distanceKm(a, b) {
  if ([a?.latitude, a?.longitude, b?.latitude, b?.longitude].some((v) => typeof v !== "number")) return null;
  const rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return Math.round(12742 * Math.asin(Math.sqrt(h)) * 10) / 10;
}

export const GET = exchangeRoute(async (req, actor) => {
  const open = await ExchangeListing.find({
    status: "open",
    units_remaining: { $gt: 0 },
    expiry_date: { $gte: minUsableExpiry() }
  })
    .populate("bloodbank_id", "name address contact_number latitude longitude")
    .populate("lot_id", "units_available")
    .lean();

  const view = open
    .filter((l) => l.bloodbank_id && l.lot_id)
    .map((l) => ({
      _id: l._id,
      lot_id: l.lot_id._id,
      blood_type: l.blood_type,
      expiry_date: l.expiry_date,
      units: Math.min(l.units_remaining, l.lot_id.units_available),
      bank: {
        _id: l.bloodbank_id._id,
        name: l.bloodbank_id.name,
        address: l.bloodbank_id.address,
        contact_number: l.bloodbank_id.contact_number
      },
      distance_km: distanceKm(actor.location, l.bloodbank_id)
    }))
    .sort((a, b) => new Date(a.expiry_date) - new Date(b.expiry_date) || (a.distance_km ?? 1e9) - (b.distance_km ?? 1e9));

  const isMine = (l) => actor.bank && String(l.bank._id) === String(actor.bank._id);
  let lots = [];
  if (actor.bank) {
    const listed = new Set(view.filter(isMine).map((l) => String(l.lot_id)));
    const expiring = await BloodInventory.find({
      bloodbank_id: actor.bank._id,
      units_available: { $gt: 0 },
      source: { $ne: "transfer" },
      expiry_date: { $gte: minUsableExpiry(), $lte: new Date(Date.now() + ALERT_DAYS * 86400000) }
    }).sort({ expiry_date: 1 }).lean();
    lots = expiring.filter((lot) => !listed.has(String(lot._id)) && !listingBlock(lot));
  }

  return {
    role: actor.role,
    available: view.filter((l) => !isMine(l) && l.units > 0),
    mine: view.filter(isMine),
    lots
  };
});

export const POST = exchangeRoute(async (req, actor) => {
  if (!actor.bank) throw new ExchangeError("Only blood banks can list units", 403);
  const body = (await req.json().catch(() => null)) || {};
  const lot = await BloodInventory.findOne({ _id: requireId(body.lot_id), bloodbank_id: actor.bank._id });
  if (!lot) throw new ExchangeError("Not found", 404);
  const blocked = listingBlock(lot);
  if (blocked) throw new ExchangeError(blocked, 409);
  const units = parseUnits(body.units, lot.units_available);
  if (!units) throw new ExchangeError(`Units must be from 1 to ${lot.units_available}`);

  try {
    const listing = await ExchangeListing.create({
      bloodbank_id: actor.bank._id,
      lot_id: lot._id,
      blood_type: lot.blood_type,
      units_listed: units,
      units_remaining: units,
      expiry_date: lot.expiry_date
    });
    return { listing };
  } catch (err) {
    if (err?.code === 11000) throw new ExchangeError("This lot is already listed", 409);
    throw err;
  }
});

export const PATCH = exchangeRoute(async (req, actor) => {
  if (!actor.bank) throw new ExchangeError("Only blood banks can withdraw listings", 403);
  const body = (await req.json().catch(() => null)) || {};
  const listing = await ExchangeListing.findOneAndUpdate(
    { _id: requireId(body.listing_id), bloodbank_id: actor.bank._id, status: "open" },
    { status: "withdrawn" },
    { new: true }
  );
  if (!listing) throw new ExchangeError("Not found", 404);
  return { listing };
});
