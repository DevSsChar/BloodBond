import BloodTransfer from "@/models/BloodTransfer.js";
import { exchangeRoute, actOnTransfer, requireId, sideOf, ExchangeError } from "@/lib/exchangeService.js";

export const GET = exchangeRoute(async (req, actor, { params }) => {
  const { id } = await params;
  const transfer = await BloodTransfer.findById(requireId(id)).lean();
  const side = transfer && sideOf(transfer, actor);
  if (!side) throw new ExchangeError("Not found", 404);
  return { transfer: { ...transfer, side } };
});

export const PATCH = exchangeRoute(async (req, actor, { params }) => {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const transfer = await actOnTransfer(actor, id, body || {});
  return { transfer: { ...transfer.toObject(), side: sideOf(transfer, actor) } };
});
