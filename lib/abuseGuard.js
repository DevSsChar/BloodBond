import connectDB from "@/db/connectDB.mjs";
import RateLimit from "@/models/RateLimit.js";

// Only trustworthy behind a proxy that sets x-forwarded-for (Vercel does).
export function clientIp(req) {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

// Seconds until the oldest hit leaves the window, i.e. until one more request is allowed.
const secondsUntilFree = (hits, now, windowMs) =>
  Math.max(1, Math.ceil((Math.min(...hits.map((h) => h.getTime())) + windowMs - now.getTime()) / 1000));

// Rolling window: at most `max` allowed hits in any `windowMs` span (no clock-aligned slots to exploit).
// Returns 0 when allowed, otherwise the seconds to wait. Blocked attempts are not recorded,
// so waiting out the window always frees you.
// Fails open: a DB problem must never block someone asking for blood.
export async function rateLimited(req, name, max, windowMs) {
  try {
    await connectDB();
    const now = new Date();
    const cutoff = new Date(now.getTime() - windowMs);
    // One atomic update: drop hits older than the window, then add this one only if under the limit.
    const doc = await RateLimit.collection.findOneAndUpdate(
      { key: `${name}:${clientIp(req)}` },
      [{
        $set: {
          hits: {
            $let: {
              vars: { recent: { $filter: { input: { $ifNull: ["$hits", []] }, cond: { $gt: ["$$this", cutoff] } } } },
              in: { $cond: [{ $lt: [{ $size: "$$recent" }, max] }, { $concatArrays: ["$$recent", [now]] }, "$$recent"] }
            }
          },
          expires_at: new Date(now.getTime() + windowMs)
        }
      }],
      { upsert: true, returnDocument: "after" }
    );
    if (doc.hits.some((h) => h.getTime() === now.getTime())) return 0;
    return secondsUntilFree(doc.hits, now, windowMs);
  } catch (err) {
    console.warn("rate limit check skipped:", err.message);
    return 0;
  }
}

/** Same rule as rateLimited but only looks: does not record a hit. Lets the page show a lockout. */
export async function rateLimitLeft(req, name, max, windowMs) {
  try {
    await connectDB();
    const now = new Date();
    const doc = await RateLimit.collection.findOne({ key: `${name}:${clientIp(req)}` });
    const recent = (doc?.hits || []).filter((h) => h.getTime() > now.getTime() - windowMs);
    return recent.length < max ? 0 : secondsUntilFree(recent, now, windowMs);
  } catch {
    return 0;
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
