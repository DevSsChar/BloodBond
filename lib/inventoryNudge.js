import BloodBank from "@/models/BloodBank.js";
import InventoryNudge from "@/models/InventoryNudge.js";
import { getFeatureFlags } from "@/lib/featureFlags.js";
import { BLOOD_TYPES, formatAge, hoursSince } from "@/lib/stockFreshness.js";
import { getAttestationsForBank, syncUnitsReportedFromInventory } from "@/lib/bloodbankStock.js";
import { btn, inlineKeyboard, sendMessage } from "@/lib/telegramBot.js";

const DEDUPE_MS = 2 * 60 * 60 * 1000;

export async function enqueueInventoryNudge({
  bloodbankId,
  reason,
  contextBloodType = null,
  hospitalRequestId = null
}) {
  const flags = getFeatureFlags();
  if (!flags.stockNudgesEnabled) return null;
  if (!bloodbankId) return null;

  const bank = await BloodBank.findById(bloodbankId);
  if (!bank || !bank.telegram_notifications_enabled) return null;
  if (!bank.telegram_chat_ids?.length) return null;

  if (reason === "stale_demand" && hospitalRequestId) {
    const existing = await InventoryNudge.findOne({ hospital_request_id: hospitalRequestId });
    if (existing) return existing;
  } else {
    const recent = await InventoryNudge.findOne({
      bloodbank_id: bloodbankId,
      reason,
      createdAt: { $gte: new Date(Date.now() - DEDUPE_MS) }
    });
    if (recent) return recent;
  }

  const created = await InventoryNudge.create({
    bloodbank_id: bloodbankId,
    reason,
    context_blood_type: contextBloodType,
    hospital_request_id: hospitalRequestId,
    verification_started_at: new Date(),
    status: "pending"
  });
  try {
    await sendNudge(created);
  } catch (err) {
    console.error("sendNudge failed", err.message);
  }
  return created;
}

export async function enqueueStaleDemandIfNeeded({ bloodbankId, bloodType, hospitalRequestId }) {
  const attestations = await getAttestationsForBank(bloodbankId);
  const doc = attestations[bloodType];
  const ageH = hoursSince(doc?.last_verified_at);
  if (ageH <= 4) return null;
  return enqueueInventoryNudge({
    bloodbankId,
    reason: "stale_demand",
    contextBloodType: bloodType,
    hospitalRequestId
  });
}

export function statusKeyboard(nudgeId) {
  return inlineKeyboard([
    [
      btn("No change", `n:${nudgeId}:no`),
      btn("Yes, something changed", `n:${nudgeId}:yes`)
    ]
  ]);
}

export async function sendStatusCheck(bloodbankId, chatId) {
  const recent = await InventoryNudge.findOne({
    bloodbank_id: bloodbankId,
    reason: "status_check",
    createdAt: { $gte: new Date(Date.now() - 8000) }
  }).sort({ createdAt: -1 });
  if (recent) return recent;

  await syncUnitsReportedFromInventory(bloodbankId);
  const bank = await BloodBank.findById(bloodbankId);
  const attestations = await getAttestationsForBank(bloodbankId);
  const nudge = await InventoryNudge.create({
    bloodbank_id: bloodbankId,
    reason: "status_check",
    verification_started_at: new Date(),
    status: "sent"
  });
  const result = await sendMessage(chatId, nudgeText(bank, nudge, attestations), statusKeyboard(nudge._id));
  nudge.telegram_message_id = result.message_id;
  await nudge.save();
  return nudge;
}

function nudgeText(bank, nudge, attestations) {
  const type = nudge.context_blood_type;
  if (nudge.reason === "status_check") {
    const lines = BLOOD_TYPES.map((t) => `${t}: ${attestations[t]?.units_reported ?? 0}`).join("\n");
    return `Current inventory — ${bank.name}\n${lines}\n\nAny changes?`;
  }
  if (nudge.reason === "stale_demand" && type) {
    const doc = attestations[type];
    const units = doc?.units_reported ?? 0;
    const age = formatAge(doc?.last_verified_at);
    return [
      `A family needs ${type}.`,
      `Your last verified count: ${units} (${age}).`,
      "Has anything changed?"
    ].join("\n");
  }
  return `Stock check — ${bank.name}\nHas anything changed since last verification?`;
}

export async function sendNudge(nudge) {
  const bank = await BloodBank.findById(nudge.bloodbank_id);
  if (!bank?.telegram_chat_ids?.length) {
    nudge.status = "skipped";
    await nudge.save();
    return;
  }
  const attestations = await getAttestationsForBank(bank._id);
  const text = nudgeText(bank, nudge, attestations);
  const keyboard = statusKeyboard(nudge._id);

  let lastMessageId = null;
  for (const chatId of bank.telegram_chat_ids) {
    const result = await sendMessage(chatId, text, keyboard);
    lastMessageId = result.message_id;
  }
  nudge.status = "sent";
  nudge.telegram_message_id = lastMessageId;
  if (!nudge.verification_started_at) nudge.verification_started_at = new Date();
  await nudge.save();
}

export async function sendPendingNudges() {
  const pending = await InventoryNudge.find({ status: "pending" }).limit(50);
  for (const nudge of pending) {
    try {
      await sendNudge(nudge);
    } catch (err) {
      console.error("sendNudge failed", nudge._id, err.message);
    }
  }
  return pending.length;
}

export function isInShiftWindow(shiftTimes, timezone, now = new Date()) {
  const times = shiftTimes?.length ? shiftTimes : ["06:00", "14:00", "22:00"];
  const tz = timezone || "Asia/Kolkata";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === "hour").value);
  const minute = Number(parts.find((p) => p.type === "minute").value);
  const nowMin = hour * 60 + minute;
  return times.some((t) => {
    const [h, m] = String(t).split(":").map(Number);
    return Math.abs(nowMin - (h * 60 + m)) <= 20;
  });
}
