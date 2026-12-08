import crypto from "crypto";

const API = "https://api.telegram.org";

function token() {
  return process.env.TELEGRAM_BOT_TOKEN;
}

function callbackSecret() {
  return process.env.TELEGRAM_CALLBACK_SECRET || process.env.NEXTAUTH_SECRET || "dev-callback";
}

export function signCallback(payload) {
  const mac = crypto.createHmac("sha256", callbackSecret()).update(payload).digest("hex").slice(0, 8);
  return `${payload}|${mac}`;
}

export function verifyCallback(data) {
  if (!data || typeof data !== "string") return null;
  const i = data.lastIndexOf("|");
  if (i < 0) return null;
  const payload = data.slice(0, i);
  const mac = data.slice(i + 1);
  const expected = crypto.createHmac("sha256", callbackSecret()).update(payload).digest("hex").slice(0, 8);
  if (mac.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  return payload;
}

export async function telegramCall(method, body) {
  const t = token();
  if (!t) throw new Error("TELEGRAM_BOT_TOKEN is not set");
  const res = await fetch(`${API}/bot${t}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  const json = await res.json();
  if (!json.ok) throw new Error(json.description || `Telegram ${method} failed`);
  return json.result;
}

export function sendMessage(chatId, text, extra = {}) {
  return telegramCall("sendMessage", { chat_id: chatId, text, ...extra });
}

export function editMessage(chatId, messageId, text, extra = {}) {
  return telegramCall("editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text,
    ...extra
  });
}

export function answerCallback(id, text) {
  return telegramCall("answerCallbackQuery", { callback_query_id: id, text: text || "" });
}

export function setWebhook(url, secretToken) {
  return telegramCall("setWebhook", {
    url,
    secret_token: secretToken,
    allowed_updates: ["message", "callback_query"]
  });
}

export function deleteWebhook() {
  return telegramCall("deleteWebhook", { drop_pending_updates: false });
}

export function getUpdates(offset) {
  return telegramCall("getUpdates", {
    offset,
    timeout: 25,
    allowed_updates: ["message", "callback_query"]
  });
}

export function verifyWebhookSecret(headerValue) {
  const expected = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!expected) return false;
  if (!headerValue || headerValue.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(headerValue), Buffer.from(expected));
}

export function inlineKeyboard(rows) {
  return { reply_markup: { inline_keyboard: rows } };
}

export function btn(text, payload) {
  return { text, callback_data: signCallback(payload) };
}
