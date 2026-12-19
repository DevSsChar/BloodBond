import mongoose from "mongoose";
import connectDB from "@/db/connectDB.mjs";
import BloodRequest from "@/models/BloodRequest.js";
import BloodBank from "@/models/BloodBank.js";
import Donor from "@/models/Doner.js";
import InAppNotification from "@/models/InAppNotification.js";
import DonorRelayMessage from "@/models/DonorRelayMessage.js";
import { checkRelayText } from "@/lib/donorMasking.js";

export const MAX_PER_HOUR = 3;
export const MAX_PER_REQUEST = 10;
const HOUR_MS = 60 * 60 * 1000;

const same = (a, b) => Boolean(a) && Boolean(b) && String(a) === String(b);

/** The person who made the request: their account, the hospital account, or the email used for an emergency request. */
export function ownsRequest(request, user) {
  if (same(request.requested_by_user, user._id) || same(request.requested_by_hospital, user._id)) return true;
  const email = request.emergency_requester_email;
  return Boolean(email) && Boolean(user.email) && String(email).toLowerCase() === String(user.email).toLowerCase();
}

const refuse = (status, error) => ({ ok: false, status, error });

/** Loads a request only for its owner. A request that is not theirs is reported as not found. */
async function ownedRequest(user, requestId) {
  if (typeof requestId !== "string" || !mongoose.isValidObjectId(requestId)) return null;
  await connectDB();
  const request = await BloodRequest.findById(requestId).lean();
  return request && ownsRequest(request, user) ? request : null;
}

/**
 * Sends a short message from the requester to the donor assigned to their request. The donor gets an in-app
 * notice and the blood bank gets a copy, so the bank can coordinate. Neither side sees a phone number.
 * The limits are checked after the message is stored, by its place in the order of messages: the first ones
 * stay and any later one is withdrawn. So messages sent at the same moment cannot slip past the limit, and the
 * first few of them still get through.
 */
export async function relayMessage({ user, requestId, text, now = new Date() }) {
  const checked = checkRelayText(text);
  if (!checked.ok) return refuse(400, checked.error);

  const request = await ownedRequest(user, requestId);
  if (!request) return refuse(404, "Request not found");
  if (!request.replacement_donor_id || request.replacement_assignment_status !== "assigned") {
    return refuse(409, "A donor has not been assigned to this request yet");
  }

  const donor = await Donor.findById(request.replacement_donor_id).select("user_id").lean();
  if (!donor?.user_id) return refuse(409, "A donor has not been assigned to this request yet");

  const stored = await DonorRelayMessage.create({
    request_id: request._id,
    from_user_id: user._id,
    donor_id: donor._id,
    text: checked.text,
    created_at: now
  });

  // Ids grow in the order messages were created, so "this id or earlier" is this message's place in line.
  const [total, lastHour] = await Promise.all([
    DonorRelayMessage.countDocuments({ request_id: request._id, _id: { $lte: stored._id } }),
    DonorRelayMessage.countDocuments({
      request_id: request._id,
      _id: { $lte: stored._id },
      created_at: { $gte: new Date(now.getTime() - HOUR_MS) }
    })
  ]);
  if (total > MAX_PER_REQUEST) {
    await DonorRelayMessage.deleteOne({ _id: stored._id });
    return refuse(429, "You have reached the limit of messages for this request. The blood bank will coordinate.");
  }
  if (lastHour > MAX_PER_HOUR) {
    await DonorRelayMessage.deleteOne({ _id: stored._id });
    return refuse(429, "Please wait a little before sending another message.");
  }

  try {
    const bank = await BloodBank.findById(request.bloodbank_id).select("user_id").lean();
    const metadata = { request_id: String(request._id), relay: true };
    const notices = [
      {
        user_id: donor.user_id,
        type: "system",
        title: "A message about the blood request",
        message: `From the patient's side: ${checked.text}`,
        metadata
      }
    ];
    if (bank?.user_id) {
      notices.push({
        user_id: bank.user_id,
        type: "system",
        title: "Message sent to the assigned donor",
        message: `The patient's side sent the assigned donor this message: "${checked.text}"`,
        metadata
      });
    }
    await InAppNotification.insertMany(notices);
  } catch (err) {
    // Nothing was delivered, so do not keep the message as if it had been.
    await DonorRelayMessage.deleteOne({ _id: stored._id });
    console.error("donor relay delivery failed:", err.message);
    return refuse(500, "Could not send the message. Please try again.");
  }

  return { ok: true, message: { _id: stored._id, text: checked.text, created_at: now } };
}

/** The sender's own messages for one request (newest first). Empty for a request that is not theirs. */
export async function sentMessages({ user, requestId }) {
  const request = await ownedRequest(user, requestId);
  if (!request) return null;
  const rows = await DonorRelayMessage.find({ request_id: request._id, from_user_id: user._id })
    .sort({ created_at: -1 })
    .limit(20)
    .select("text created_at")
    .lean();
  return rows.map((r) => ({ _id: r._id, text: r.text, created_at: r.created_at }));
}
