import { spawn } from "child_process";
import { fileURLToPath } from "url";
import path from "path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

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

function shutdown() {
  next.kill();
  bot.kill();
  process.exit();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
next.on("exit", (code) => process.exit(code ?? 0));
