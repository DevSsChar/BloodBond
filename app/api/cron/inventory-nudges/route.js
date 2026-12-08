import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import BloodBank from "@/models/BloodBank.js";
import BloodInventory from "@/models/BloodInventory.js";
import { getFeatureFlags } from "@/lib/featureFlags.js";
import { enqueueInventoryNudge, isInShiftWindow, sendPendingNudges } from "@/lib/inventoryNudge.js";

function isAuthorizedCron(req) {
  const header = req.headers.get("x-cron-secret");
  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  return Boolean(process.env.CRON_SECRET) && (header === process.env.CRON_SECRET || bearer === process.env.CRON_SECRET);
}

export async function GET(req) {
  return POST(req);
}

export async function POST(req) {
  try {
    if (!isAuthorizedCron(req)) {
      return NextResponse.json({ error: "Unauthorized cron invocation" }, { status: 401 });
    }
    if (!getFeatureFlags().stockNudgesEnabled) {
      return NextResponse.json({ message: "Stock nudges disabled", sent: 0 });
    }

    await connectDB();
    const banks = await BloodBank.find({
      telegram_notifications_enabled: true,
      telegram_chat_ids: { $exists: true, $ne: [] }
    });

    let shiftQueued = 0;
    let expiryQueued = 0;
    const now = new Date();
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);

    for (const bank of banks) {
      if (isInShiftWindow(bank.shift_times_local, bank.timezone, now)) {
        await enqueueInventoryNudge({ bloodbankId: bank._id, reason: "shift_change" });
        shiftQueued += 1;
      }
    }

    const expiring = await BloodInventory.aggregate([
      { $match: { expiry_date: { $gte: start, $lte: end }, units_available: { $gt: 0 } } },
      { $group: { _id: "$bloodbank_id" } }
    ]);
    for (const row of expiring) {
      await enqueueInventoryNudge({
        bloodbankId: row._id,
        reason: "inventory_event",
        contextBloodType: null
      });
      expiryQueued += 1;
    }

    const sent = await sendPendingNudges();
    return NextResponse.json({ ok: true, shiftQueued, expiryQueued, sent });
  } catch (error) {
    console.error("inventory-nudges cron", error);
    return NextResponse.json({ error: "Cron failed" }, { status: 500 });
  }
}
