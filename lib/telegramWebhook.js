import bcrypt from "bcrypt";
import BloodBank from "@/models/BloodBank.js";
import InventoryNudge from "@/models/InventoryNudge.js";
import TelegramChatSession from "@/models/TelegramChatSession.js";
import { BLOOD_TYPES } from "@/lib/stockFreshness.js";
import {
  addReceivedLot,
  applyLotDecreases,
  confirmAllTypesUnchanged,
  getLotsForType
} from "@/lib/bloodbankStock.js";
import { formatLotDay, parseExpiryDate } from "@/lib/lotEdits.js";
import { sendStatusCheck } from "@/lib/inventoryNudge.js";
import { isChatLinked } from "@/lib/telegramLink.js";
import { handleContactShare, startPhoneVerification } from "@/lib/telegramVerification.js";
import {
  answerCallback,
  btn,
  editMessage,
  inlineKeyboard,
  sendMessage,
  verifyCallback
} from "@/lib/telegramBot.js";

const MAX_OTP_ATTEMPTS = 5;

async function handleAuthKey(chatId, session, text) {
  const prefix = text.length >= 11 ? text.slice(3, 11) : "";
  const bank = await BloodBank.findOne({ telegram_auth_key_prefix: prefix });
  if (!bank?.telegram_auth_key_hash) {
    return sendMessage(chatId, "Unknown key. Generate a new one on the dashboard.");
  }
  const ok = await bcrypt.compare(text, bank.telegram_auth_key_hash);
  if (!ok) return sendMessage(chatId, "Invalid key. If the key was rotated, use the new one from the dashboard.");
  session.pending_key = "ok";
  session.bloodbank_id = bank._id;
  session.step = "await_otp";
  await session.save();
  return sendMessage(chatId, "Enter the 6-digit code shown on the dashboard.");
}

async function dropStaleLink(session) {
  session.bloodbank_id = null;
  session.nudge_id = null;
  session.step = "await_key";
  session.pending_key = null;
  await session.save();
}

async function requireActiveLink(session, chatId) {
  if (!session.bloodbank_id) return null;
  const bank = await BloodBank.findById(session.bloodbank_id);
  if (!isChatLinked(bank, chatId)) {
    await dropStaleLink(session);
    return null;
  }
  return bank;
}

async function sessionFor(chatId) {
  return TelegramChatSession.findOneAndUpdate(
    { chat_id: chatId },
    { $setOnInsert: { chat_id: chatId, step: "idle" } },
    { upsert: true, new: true }
  );
}

function typeKeyboard(nudgeId) {
  const rows = [];
  for (let i = 0; i < BLOOD_TYPES.length; i += 4) {
    rows.push(
      BLOOD_TYPES.slice(i, i + 4).map((t) => btn(t, `t:${nudgeId}:${t}`))
    );
  }
  return inlineKeyboard(rows);
}

function changeKeyboard(nudgeId, bloodType) {
  return inlineKeyboard([
    [
      btn("Decrease", `k:${nudgeId}:dec:${bloodType}`),
      btn("Add units", `k:${nudgeId}:add:${bloodType}`)
    ],
    [btn("Back", `n:${nudgeId}:yes`)]
  ]);
}

function decreaseKeyboard(nudgeId, draft) {
  const rows = (draft.order || []).map((id, i) => [
    btn(String(draft.labels[id]), `m:${nudgeId}:${i}:z`),
    btn(`− ${draft.lots[id]}`, `m:${nudgeId}:${i}:m`)
  ]);
  rows.push([btn("Submit", `m:${nudgeId}:s`), btn("Back", `n:${nudgeId}:yes`)]);
  return inlineKeyboard(rows);
}

function addCountKeyboard(nudgeId, n) {
  return inlineKeyboard([
    [btn("−", `a:${nudgeId}:m`), btn(String(n), `a:${nudgeId}:z`), btn("+", `a:${nudgeId}:p`)],
    [btn("Next: expiry", `a:${nudgeId}:n`), btn("Back", `n:${nudgeId}:yes`)]
  ]);
}

function afterSubmitKeyboard(nudgeId) {
  return inlineKeyboard([
    [btn("Update another type", `n:${nudgeId}:yes`), btn("Done", `n:${nudgeId}:done`)]
  ]);
}

function lotLines(draft) {
  const order = draft?.order || [];
  if (!order.length) return "No lots on the shelf.";
  return order.map((id) => `${draft.labels[id]}: ${draft.lots[id]}`).join("\n");
}

async function snapshotLots(session, bloodbankId, bloodType) {
  const lots = await getLotsForType(bloodbankId, bloodType);
  session.pending_blood_type = bloodType;
  session.draft_units_by_type = {
    lots: Object.fromEntries(lots.map((l) => [String(l._id), l.units_available])),
    order: lots.map((l) => String(l._id)),
    labels: Object.fromEntries(lots.map((l) => [String(l._id), formatLotDay(l.expiry_date)])),
    newUnits: 1
  };
  session.markModified("draft_units_by_type");
  return session.draft_units_by_type;
}

const seenUpdateIds = new Map();

function alreadyHandled(updateId) {
  if (updateId == null) return false;
  const now = Date.now();
  if (seenUpdateIds.has(updateId)) return true;
  seenUpdateIds.set(updateId, now);
  if (seenUpdateIds.size > 300) {
    for (const [id, at] of seenUpdateIds) {
      if (now - at > 10 * 60 * 1000) seenUpdateIds.delete(id);
    }
  }
  return false;
}

export async function handleTelegramUpdate(update) {
  if (alreadyHandled(update.update_id)) return;
  if (update.callback_query) return handleCallback(update.callback_query);
  if (update.message) return handleMessage(update.message);
}

async function handleMessage(message) {
  const chatId = message.chat.id;
  const text = (message.text || "").trim();

  // Requester phone verification for emergency requests (deep link: /start rv_<id>_<secret>).
  const verifyStart = text.match(/^\/start(?:@\w+)?\s+rv_([a-f\d]{24})_([a-f\d]{32})$/i);
  if (verifyStart) return startPhoneVerification(message, verifyStart[1], verifyStart[2]);
  if (message.contact) return handleContactShare(message);

  const session = await sessionFor(chatId);

  const startMatch = text.match(/^\/start(?:@\w+)?(?:\s+(.+))?$/i);
  if (startMatch) {
    session.step = "await_key";
    session.pending_key = null;
    session.bloodbank_id = null;
    await session.save();
    const startKey = startMatch[1]?.trim();
    if (startKey) {
      return handleAuthKey(chatId, session, startKey);
    }
    return sendMessage(
      chatId,
      "Send the blood bank auth key from your dashboard, then the one-time code shown there."
    );
  }

  if (text === "/unlink") {
    if (session.bloodbank_id) {
      await BloodBank.findByIdAndUpdate(session.bloodbank_id, {
        $pull: { telegram_chat_ids: chatId }
      });
    }
    session.bloodbank_id = null;
    session.step = "idle";
    await session.save();
    return sendMessage(chatId, "This chat is unlinked.");
  }

  if (/^\/status(?:@\w+)?$/i.test(text)) {
    const bank = await requireActiveLink(session, chatId);
    if (!bank) {
      return sendMessage(chatId, "This chat is not linked. Send /start, then the current auth key and OTP.");
    }
    return sendStatusCheck(bank._id, chatId);
  }

  if (session.step === "await_expiry") {
    const bank = await requireActiveLink(session, chatId);
    if (!bank) {
      return sendMessage(chatId, "This chat is not linked. Send /start, then the current auth key and OTP.");
    }
    const expiry = parseExpiryDate(text);
    if (!expiry) {
      return sendMessage(chatId, "Send expiry as YYYY-MM-DD (today or later).");
    }
    const bloodType = session.pending_blood_type;
    const n = Math.max(1, Number(session.draft_units_by_type?.newUnits) || 1);
    let verifiedAt = new Date();
    if (session.nudge_id) {
      const nudge = await InventoryNudge.findById(session.nudge_id);
      if (nudge?.verification_started_at) verifiedAt = nudge.verification_started_at;
    }
    const total = await addReceivedLot(bank._id, bloodType, n, expiry, verifiedAt);
    const nudgeId = session.nudge_id;
    session.step = "pick_type";
    session.pending_blood_type = null;
    await session.save();
    if (nudgeId) {
      return sendMessage(
        chatId,
        `Added ${n} ${bloodType} expiring ${formatLotDay(expiry)}. Total now ${total}. Update another type?`,
        afterSubmitKeyboard(nudgeId)
      );
    }
    return sendMessage(chatId, `Added ${n} ${bloodType}. Total now ${total}.`);
  }

  if (session.step === "await_key" || (session.step === "idle" && text.startsWith("bb_"))) {
    return handleAuthKey(chatId, session, text);
  }

  if (session.step === "await_otp") {
    const bank = await BloodBank.findById(session.bloodbank_id);
    if (!bank) {
      session.step = "await_key";
      await session.save();
      return sendMessage(chatId, "Bank not found. Send the auth key again.");
    }
    if (!bank.telegram_auth_key_hash) {
      await dropStaleLink(session);
      return sendMessage(chatId, "Auth key was rotated or revoked. Send the new key from the dashboard.");
    }
    if (!bank.telegram_otp_hash || !bank.telegram_otp_expires_at || bank.telegram_otp_expires_at < new Date()) {
      session.step = "await_key";
      session.bloodbank_id = null;
      await session.save();
      return sendMessage(chatId, "Code expired. Generate a new code on the dashboard and /start again.");
    }
    if ((bank.telegram_otp_attempts || 0) >= MAX_OTP_ATTEMPTS) {
      return sendMessage(chatId, "Too many attempts. Generate a new code on the dashboard.");
    }
    const match = await bcrypt.compare(text, bank.telegram_otp_hash);
    if (!match) {
      bank.telegram_otp_attempts = (bank.telegram_otp_attempts || 0) + 1;
      await bank.save();
      return sendMessage(chatId, "Wrong code.");
    }
    if (!bank.telegram_chat_ids.includes(chatId)) {
      bank.telegram_chat_ids.push(chatId);
    }
    bank.telegram_otp_hash = null;
    bank.telegram_otp_expires_at = null;
    bank.telegram_otp_attempts = 0;
    await bank.save();
    session.step = "idle";
    session.pending_key = null;
    await session.save();
    return sendMessage(chatId, `Linked to ${bank.name}. You will get stock checks here.`);
  }
}

async function requireLinkedNudge(query, payload) {
  const chatId = query.message.chat.id;
  const session = await sessionFor(chatId);
  const [, nudgeId, rest] = payload.split(":");
  const nudge = await InventoryNudge.findById(nudgeId);
  if (!nudge) {
    await answerCallback(query.id, "This check expired");
    return null;
  }
  const bank = await requireActiveLink(session, chatId);
  if (!bank || String(bank._id) !== String(nudge.bloodbank_id)) {
    await answerCallback(query.id, "Not authorized. Send /start to reauthenticate.");
    return null;
  }
  return { chatId, session, nudge, rest, nudgeId };
}

async function handleCallback(query) {
  const payload = verifyCallback(query.data);
  if (!payload) {
    await answerCallback(query.id, "Invalid button");
    return;
  }
  const chatId = query.message.chat.id;
  const messageId = query.message.message_id;

  if (payload.startsWith("n:")) {
    const ctx = await requireLinkedNudge(query, payload);
    if (!ctx) return;
    const { session, nudge, rest } = ctx;
    if (rest === "no") {
      await confirmAllTypesUnchanged(nudge.bloodbank_id, nudge.verification_started_at);
      nudge.status = "completed";
      await nudge.save();
      session.step = "idle";
      session.nudge_id = null;
      await session.save();
      await answerCallback(query.id, "All types verified");
      return editMessage(chatId, messageId, "No change. All blood types marked verified as of this check.");
    }
    if (rest === "done") {
      nudge.status = "completed";
      await nudge.save();
      session.step = "idle";
      session.nudge_id = null;
      await session.save();
      await answerCallback(query.id, "Done");
      return editMessage(chatId, messageId, "Stock check finished.");
    }
    if (rest === "yes") {
      session.step = "pick_type";
      session.nudge_id = nudge._id;
      await session.save();
      await answerCallback(query.id);
      return editMessage(chatId, messageId, "Which blood type changed?", typeKeyboard(nudge._id));
    }
  }

  if (payload.startsWith("t:")) {
    const parts = payload.split(":");
    const nudgeId = parts[1];
    const bloodType = parts.slice(2).join(":");
    if (!BLOOD_TYPES.includes(bloodType)) {
      await answerCallback(query.id, "Unknown type");
      return;
    }
    const nudge = await InventoryNudge.findById(nudgeId);
    const session = await sessionFor(chatId);
    const bank = await requireActiveLink(session, chatId);
    if (!nudge || !bank || String(bank._id) !== String(nudge.bloodbank_id)) {
      await answerCallback(query.id, "Not authorized. Send /start to reauthenticate.");
      return;
    }
    const draft = await snapshotLots(session, nudge.bloodbank_id, bloodType);
    session.step = "choose_change";
    session.nudge_id = nudge._id;
    await session.save();
    await answerCallback(query.id);
    return editMessage(
      chatId,
      messageId,
      `${bloodType} on the shelf:\n${lotLines(draft)}\n\nDecrease existing lots, or add new units as a new lot.`,
      changeKeyboard(nudge._id, bloodType)
    );
  }

  if (payload.startsWith("k:")) {
    const parts = payload.split(":");
    const nudgeId = parts[1];
    const kind = parts[2];
    const bloodType = parts.slice(3).join(":");
    if (!BLOOD_TYPES.includes(bloodType) || (kind !== "dec" && kind !== "add")) {
      await answerCallback(query.id, "Unknown type");
      return;
    }
    const nudge = await InventoryNudge.findById(nudgeId);
    const session = await sessionFor(chatId);
    const bank = await requireActiveLink(session, chatId);
    if (!nudge || !bank || String(bank._id) !== String(nudge.bloodbank_id)) {
      await answerCallback(query.id, "Not authorized. Send /start to reauthenticate.");
      return;
    }
    const draft = await snapshotLots(session, nudge.bloodbank_id, bloodType);
    session.nudge_id = nudge._id;
    if (kind === "dec") {
      if (!(draft.order || []).length) {
        session.step = "choose_change";
        await session.save();
        await answerCallback(query.id, "Nothing to decrease");
        return editMessage(
          chatId,
          messageId,
          `${bloodType}: no lots to decrease. Add units instead.`,
          changeKeyboard(nudge._id, bloodType)
        );
      }
      session.step = "decrease_lots";
      await session.save();
      await answerCallback(query.id);
      return editMessage(
        chatId,
        messageId,
        `${bloodType}: tap − on a lot, then Submit.`,
        decreaseKeyboard(nudge._id, draft)
      );
    }
    session.step = "add_units";
    draft.newUnits = 1;
    session.draft_units_by_type = draft;
    session.markModified("draft_units_by_type");
    await session.save();
    await answerCallback(query.id);
    return editMessage(
      chatId,
      messageId,
      `${bloodType} already on the shelf:\n${lotLines(draft)}\n\nHow many new units (new lot)?`,
      addCountKeyboard(nudge._id, 1)
    );
  }

  if (payload.startsWith("m:")) {
    const parts = payload.split(":");
    const nudgeId = parts[1];
    const action = parts[parts.length - 1];
    const nudge = await InventoryNudge.findById(nudgeId);
    const session = await sessionFor(chatId);
    const bank = await requireActiveLink(session, chatId);
    if (!nudge || !bank || String(bank._id) !== String(nudge.bloodbank_id)) {
      await answerCallback(query.id, "Not authorized. Send /start to reauthenticate.");
      return;
    }
    const bloodType = session.pending_blood_type;
    const draft = session.draft_units_by_type || {};
    if (action === "z") {
      await answerCallback(query.id);
      return;
    }
    if (action === "s") {
      const total = await applyLotDecreases(
        nudge.bloodbank_id,
        bloodType,
        draft.lots,
        nudge.verification_started_at
      );
      session.step = "pick_type";
      session.pending_blood_type = null;
      await session.save();
      await answerCallback(query.id, "Saved");
      return editMessage(
        chatId,
        messageId,
        `${bloodType} now ${total}. Update another type?`,
        afterSubmitKeyboard(nudge._id)
      );
    }
    const idx = Number(parts[2]);
    const id = (draft.order || [])[idx];
    if (!id) {
      await answerCallback(query.id, "Unknown lot");
      return;
    }
    draft.lots[id] = Math.max(0, Number(draft.lots[id] || 0) - 1);
    session.draft_units_by_type = draft;
    session.markModified("draft_units_by_type");
    await session.save();
    await answerCallback(query.id);
    return editMessage(
      chatId,
      messageId,
      `${bloodType}: tap − on a lot, then Submit.`,
      decreaseKeyboard(nudge._id, draft)
    );
  }

  if (payload.startsWith("a:")) {
    const parts = payload.split(":");
    const nudgeId = parts[1];
    const action = parts[2];
    const nudge = await InventoryNudge.findById(nudgeId);
    const session = await sessionFor(chatId);
    const bank = await requireActiveLink(session, chatId);
    if (!nudge || !bank || String(bank._id) !== String(nudge.bloodbank_id)) {
      await answerCallback(query.id, "Not authorized. Send /start to reauthenticate.");
      return;
    }
    const draft = session.draft_units_by_type || { newUnits: 1 };
    if (action === "z") {
      await answerCallback(query.id);
      return;
    }
    if (action === "p") draft.newUnits = (Number(draft.newUnits) || 1) + 1;
    if (action === "m") draft.newUnits = Math.max(1, (Number(draft.newUnits) || 1) - 1);
    if (action === "n") {
      session.step = "await_expiry";
      session.draft_units_by_type = draft;
      session.markModified("draft_units_by_type");
      await session.save();
      await answerCallback(query.id);
      return editMessage(
        chatId,
        messageId,
        `Send expiry for ${draft.newUnits} new ${session.pending_blood_type} as YYYY-MM-DD.`
      );
    }
    session.draft_units_by_type = draft;
    session.markModified("draft_units_by_type");
    await session.save();
    await answerCallback(query.id);
    return editMessage(
      chatId,
      messageId,
      `${session.pending_blood_type} already on the shelf:\n${lotLines(draft)}\n\nHow many new units (new lot)?`,
      addCountKeyboard(nudge._id, draft.newUnits)
    );
  }

  await answerCallback(query.id);
}
