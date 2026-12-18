import BloodTransfer from "@/models/BloodTransfer.js";
import { exchangeRoute, createTransfer, sideOf } from "@/lib/exchangeService.js";

export const GET = exchangeRoute(async (req, actor) => {
  const mine = [{ to_user_id: actor.userId }];
  if (actor.bank) mine.push({ from_bank_id: actor.bank._id });
  const transfers = await BloodTransfer.find({ $or: mine })
    .select("-history -bag_numbers")
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  return { transfers: transfers.map((t) => ({ ...t, side: sideOf(t, actor) })) };
});

export const POST = exchangeRoute(async (req, actor) => {
  const body = (await req.json().catch(() => null)) || {};
  return { transfer: await createTransfer(actor, body) };
});
