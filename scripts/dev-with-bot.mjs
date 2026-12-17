import { spawn } from "child_process";
import { fileURLToPath } from "url";
import path from "path";
import dotenv from "dotenv";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(root, ".env.local") });

const next = spawn("npx next dev --turbopack", {
  cwd: root,
  stdio: "inherit",
  shell: true
});

const bot = spawn("node scripts/telegram-poll.mjs", {
  cwd: root,
  stdio: "inherit",
  shell: true
});

let emailTimer = null;
const cronSecret = process.env.CRON_SECRET;
const hasSmtp = Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
const appUrl = (process.env.NEXTAUTH_URL || "http://localhost:3000").replace(/\/$/, "");

if (cronSecret && hasSmtp) {
  emailTimer = setInterval(async () => {
    try {
      await fetch(`${appUrl}/api/cron/donation-emails`, {
        method: "POST",
        headers: { "x-cron-secret": cronSecret }
      });
    } catch {
      // Next dev server may still be booting
    }
  }, 60 * 1000);
}

// Daily near-expiry check: once shortly after start, then every 24 hours.
const runNearExpiry = () =>
  fetch(`${appUrl}/api/cron/near-expiry`, {
    method: "POST",
    headers: { "x-cron-secret": cronSecret }
  }).catch(() => {});
const expiryTimers = cronSecret
  ? [setTimeout(runNearExpiry, 60 * 1000), setInterval(runNearExpiry, 24 * 60 * 60 * 1000)]
  : [];

function shutdown() {
  if (emailTimer) clearInterval(emailTimer);
  expiryTimers.forEach(clearTimeout);
  next.kill();
  bot.kill();
  process.exit();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
next.on("exit", (code) => {
  if (emailTimer) clearInterval(emailTimer);
  process.exit(code ?? 0);
});
