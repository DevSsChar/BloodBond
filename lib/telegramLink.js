import TelegramChatSession from "@/models/TelegramChatSession.js";
import { sendMessage } from "@/lib/telegramBot.js";

const SESSION_RESET = {
  bloodbank_id: null,
  nudge_id: null,
  step: "await_key",
  pending_key: null,
  pending_blood_type: null,
  draft_units_by_type: {}
};

export async function forceUnlinkBloodBankTelegram(bloodBank, message) {
  const fromBank = bloodBank.telegram_chat_ids || [];
  const fromSessions = await TelegramChatSession.find({ bloodbank_id: bloodBank._id })
    .select("chat_id")
    .lean();
  const chatIds = [...new Set([...fromBank, ...fromSessions.map((s) => s.chat_id)])];

  await TelegramChatSession.updateMany(
    { $or: [{ bloodbank_id: bloodBank._id }, { chat_id: { $in: chatIds } }] },
    { $set: SESSION_RESET }
  );

  bloodBank.telegram_chat_ids = [];

  if (message && chatIds.length) {
    await Promise.all(
      chatIds.map((id) =>
        sendMessage(id, message).catch((err) => {
          console.error("telegram unlink notify", id, err.message);
        })
      )
    );
  }

  return chatIds;
}

export function isChatLinked(bank, chatId) {
  return Boolean(bank?.telegram_auth_key_hash && bank.telegram_chat_ids?.includes(chatId));
}
