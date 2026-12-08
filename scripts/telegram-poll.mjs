import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(root, ".env.local") });

const lockPath = path.join(root, ".telegram-poll.lock");

function pidAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

if (fs.existsSync(lockPath)) {
  const old = Number(fs.readFileSync(lockPath, "utf8"));
  if (pidAlive(old) && old !== process.pid) {
    console.error(`telegram-poll: already running (pid ${old}). Stop that process first.`);
    process.exit(0);
  }
}
fs.writeFileSync(lockPath, String(process.pid));
const clearLock = () => {
  try {
    if (Number(fs.readFileSync(lockPath, "utf8")) === process.pid) fs.unlinkSync(lockPath);
  } catch {}
};
process.on("exit", clearLock);
process.on("SIGINT", () => process.exit(0));
process.on("SIGTERM", () => process.exit(0));

const token = process.env.TELEGRAM_BOT_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
const appUrl = (process.env.NEXTAUTH_URL || "http://localhost:3000").replace(/\/$/, "");

if (!token || !secret) {
  console.error("telegram-poll: TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET required");
  process.exit(1);
}

async function tg(method, body) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  return res.json();
}

async function forward(update) {
  const res = await fetch(`${appUrl}/api/telegram/webhook`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-telegram-bot-api-secret-token": secret
    },
    body: JSON.stringify(update)
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`webhook ${res.status} ${text}`);
  }
}

const dropped = await tg("deleteWebhook", { drop_pending_updates: false });
if (!dropped.ok) {
  console.error("telegram-poll: deleteWebhook failed", dropped.description);
  process.exit(1);
}

console.log(`Telegram poller forwarding to ${appUrl}/api/telegram/webhook`);

let offset = 0;
while (true) {
  try {
    const json = await tg("getUpdates", {
      offset,
      timeout: 25,
      allowed_updates: ["message", "callback_query"]
    });
    if (!json.ok) {
      console.error("telegram-poll: getUpdates", json.description);
      await new Promise((r) => setTimeout(r, 3000));
      continue;
    }
    for (const update of json.result) {
      offset = update.update_id + 1;
      try {
        await forward(update);
      } catch (err) {
        console.error("telegram-poll: forward", err.message);
      }
    }
  } catch (err) {
    console.error("telegram-poll:", err.message);
    await new Promise((r) => setTimeout(r, 3000));
  }
}
