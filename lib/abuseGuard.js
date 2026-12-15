import connectDB from "@/db/connectDB.mjs";
import RateLimit from "@/models/RateLimit.js";

// Only trustworthy behind a proxy that sets x-forwarded-for (Vercel does).
export function clientIp(req) {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

// shortcut: fixed window (up to 2x burst at a boundary), upgrade to sliding if abused.
// Fails open: a DB problem must never block someone asking for blood.
export async function rateLimited(req, name, max, windowMs) {
  try {
    await connectDB();
    const now = Date.now();
    const key = `${name}:${clientIp(req)}:${Math.floor(now / windowMs)}`;
    const update = { $inc: { count: 1 }, $setOnInsert: { expires_at: new Date(now + 2 * windowMs) } };
    let doc;
    try {
      doc = await RateLimit.findOneAndUpdate({ key }, update, { upsert: true, new: true });
    } catch (err) {
      if (err.code !== 11000) throw err; // two first hits raced on the unique key
      doc = await RateLimit.findOneAndUpdate({ key }, update, { new: true });
    }
    return doc.count > max;
  } catch (err) {
    console.warn("rate limit check skipped:", err.message);
    return false;
  }
}

// Cooldowns reuse the RateLimit collection: a live document means "locked until expires_at".
const cooldownKey = (k) => `cooldown:${k}`;

export async function setCooldown(keys, ms) {
  try {
    await connectDB();
    const expires_at = new Date(Date.now() + ms);
    await Promise.all(keys.map((k) =>
      RateLimit.updateOne({ key: cooldownKey(k) }, { $set: { count: 1, expires_at } }, { upsert: true })
    ));
  } catch (err) {
    console.warn("cooldown not set:", err.message);
  }
}

/** Seconds left on the longest active cooldown among keys, or 0. Fails open. */
export async function cooldownLeft(keys) {
  try {
    await connectDB();
    const docs = await RateLimit.find({ key: { $in: keys.map(cooldownKey) }, expires_at: { $gt: new Date() } });
    if (!docs.length) return 0;
    return Math.ceil((Math.max(...docs.map((d) => d.expires_at.getTime())) - Date.now()) / 1000);
  } catch {
    return 0;
  }
}
