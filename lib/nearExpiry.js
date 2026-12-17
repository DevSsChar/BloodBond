import BloodBank from "@/models/BloodBank.js";
import User from "@/models/user.js";
import BloodInventory from "@/models/BloodInventory.js";
import ExchangeListing from "@/models/ExchangeListing.js";
import BloodTransfer from "@/models/BloodTransfer.js";
import { isMailerConfigured, sendMail } from "@/lib/mailer.js";
import { sendMessage } from "@/lib/telegramBot.js";
import { needsAlert, minUsableExpiry, ALERT_DAYS } from "@/lib/exchange.js";

/** Listings and pending requests that can no longer be approved. */
async function closeDead(now) {
  const cutoff = minUsableExpiry(now);
  const listings = await ExchangeListing.updateMany(
    { status: "open", expiry_date: { $lt: cutoff } },
    { status: "expired" }
  );
  const requests = await BloodTransfer.updateMany(
    { status: "requested", expiry_date: { $lt: cutoff } },
    {
      $set: { status: "declined" },
      $push: { history: { status: "declined", at: now, note: "Under 24 hours left before expiry" } }
    }
  );
  return { expiredListings: listings.modifiedCount, declinedRequests: requests.modifiedCount };
}

function alertText(bank, lots) {
  const day = (d) => d.toLocaleDateString("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });
  const base = (process.env.NEXTAUTH_URL || "http://localhost:3000").replace(/\/$/, "");
  return [
    `${bank.name}: these units expire within ${ALERT_DAYS} days.`,
    ...lots.map((l) => `- ${l.blood_type}: ${l.units_available} unit(s), expires ${day(l.expiry_date)}`),
    `List them for other banks and hospitals: ${base}/exchange`
  ].join("\n");
}

/** Sends to every channel the bank has. Returns false only if there were channels and all failed. */
async function tellBank(bank, lots) {
  const text = alertText(bank, lots);
  const sends = [];
  if (process.env.TELEGRAM_BOT_TOKEN && bank.telegram_notifications_enabled) {
    for (const chatId of bank.telegram_chat_ids || []) sends.push(sendMessage(chatId, text));
  }
  const user = isMailerConfigured() ? await User.findById(bank.user_id).select("email") : null;
  if (user?.email) {
    sends.push(sendMail({ to: user.email, subject: "Blood units expiring soon", text }));
  }
  const results = await Promise.allSettled(sends);
  for (const r of results) if (r.status === "rejected") console.error("near-expiry alert", r.reason?.message);
  return { sent: results.filter((r) => r.status === "fulfilled").length, ok: !results.length || results.some((r) => r.status === "fulfilled") };
}

/** The daily check. Safe to run again: each lot is announced once. */
export async function runNearExpiryCheck(now = new Date()) {
  const closed = await closeDead(now);

  const listed = await ExchangeListing.distinct("lot_id", { status: "open" });
  const candidates = await BloodInventory.find({
    _id: { $nin: listed },
    units_available: { $gt: 0 },
    source: { $ne: "transfer" },
    expiry_alerted_at: null,
    expiry_date: { $gte: minUsableExpiry(now), $lte: new Date(now.getTime() + ALERT_DAYS * 86400000) }
  }).sort({ expiry_date: 1 }).lean();

  const byBank = new Map();
  for (const lot of candidates.filter((l) => needsAlert(l, now))) {
    // Claim the lot before sending, so two runs at once cannot both announce it.
    const claim = await BloodInventory.updateOne({ _id: lot._id, expiry_alerted_at: null }, { expiry_alerted_at: now });
    if (!claim.modifiedCount) continue;
    const key = String(lot.bloodbank_id);
    byBank.set(key, [...(byBank.get(key) || []), lot]);
  }

  let lotsAlerted = 0;
  let messagesSent = 0;
  let banksFailed = 0;
  for (const [bankId, lots] of byBank) {
    try {
      const bank = await BloodBank.findById(bankId);
      if (!bank) continue;
      const { sent, ok } = await tellBank(bank, lots);
      messagesSent += sent;
      if (!ok) throw new Error("every channel failed");
      lotsAlerted += lots.length;
    } catch (err) {
      console.error("near-expiry bank", bankId, err.message);
      banksFailed += 1;
      await BloodInventory.updateMany({ _id: { $in: lots.map((l) => l._id) } }, { expiry_alerted_at: null });
    }
  }
  return { ...closed, lotsAlerted, messagesSent, banksFailed };
}
