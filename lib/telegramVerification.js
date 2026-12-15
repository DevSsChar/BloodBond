import { sendMessage } from "@/lib/telegramBot.js";
import { getFeatureFlags } from "@/lib/featureFlags.js";
import { loadVerification, MISMATCH_COOLDOWN_MS } from "@/lib/emergencyVerification.js";
import { cooldownLeft, setCooldown } from "@/lib/abuseGuard.js";
import { normalizeIndianMobile } from "@/lib/validators.js";
import PhoneVerification from "@/models/PhoneVerification.js";

const SHARE_KEYBOARD = {
  reply_markup: {
    keyboard: [[{ text: "Share my phone number", request_contact: true }]],
    resize_keyboard: true,
    one_time_keyboard: true
  }
};
const REMOVE_KEYBOARD = { reply_markup: { remove_keyboard: true } };

export async function startPhoneVerification(message, id, secret) {
  const chatId = message.chat.id;
  if (!getFeatureFlags().emergencyVerificationEnabled) {
    return sendMessage(chatId, "Phone verification is not available right now.");
  }
  if (message.chat.type !== "private") return null;

  const wait = await cooldownLeft([`tg:${message.from?.id}`]);
  if (wait > 0) {
    return sendMessage(chatId, `The last number did not match. Please wait ${wait} seconds before trying again.`);
  }

  const verification = await loadVerification(id, secret);
  if (!verification || verification.status !== "pending") {
    return sendMessage(chatId, "This verification link has expired or was already used. Please start again from the emergency page.");
  }
  verification.telegram_chat_id = chatId;
  await verification.save();
  return sendMessage(
    chatId,
    "To confirm your emergency request, tap the button below to share your phone number. It must be the same number you entered on the website. It is only used to verify you and is deleted after the request is completed.",
    SHARE_KEYBOARD
  );
}

export async function handleContactShare(message) {
  const chatId = message.chat.id;
  if (!getFeatureFlags().emergencyVerificationEnabled || message.chat.type !== "private") return null;

  const verification = await PhoneVerification.findOne({
    telegram_chat_id: chatId,
    status: "pending",
    expected_mobile: { $type: "string" },
    expires_at: { $gt: new Date() }
  }).sort({ createdAt: -1 });
  if (!verification) {
    return sendMessage(chatId, "No verification is waiting. Start again from the emergency page.", REMOVE_KEYBOARD);
  }

  const contact = message.contact;
  // Reject forwarded or hand-picked contacts: it must be the sender's own number.
  if (!contact || contact.user_id !== message.from?.id) {
    return sendMessage(chatId, "Please use the button to share your own phone number.", SHARE_KEYBOARD);
  }

  verification.telegram_user_id = message.from.id;
  const shared = normalizeIndianMobile(contact.phone_number);
  if (shared !== verification.expected_mobile) {
    verification.status = "mismatch";
    await verification.save();
    // Lock both the browser's IP and this Telegram account so neither can retry immediately.
    await setCooldown([`ip:${verification.start_ip}`, `tg:${message.from.id}`], MISMATCH_COOLDOWN_MS);
    return sendMessage(
      chatId,
      "That number does not match the one entered on the website. For safety, please wait 2 minutes before trying again.",
      REMOVE_KEYBOARD
    );
  }

  verification.status = "verified";
  verification.verified_mobile = shared;
  await verification.save();
  return sendMessage(chatId, "Number verified. Go back to the emergency page to continue.", REMOVE_KEYBOARD);
}
