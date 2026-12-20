import BloodRequest from "@/models/BloodRequest.js";
import InAppNotification from "@/models/InAppNotification.js";
import User from "@/models/user.js";
import { isMailerConfigured, sendMail } from "@/lib/mailer.js";
import {
  buildNotificationSignature,
  buildTrackingProjection,
  shouldNotifyTransition
} from "@/lib/requestTracking.js";

/**
 * Sends a single notification when a request's tracking state materially changes.
 * Uses an atomic signature update so repeated saves or races never flood families.
 */
export async function notifyRequestChange(requestDoc) {
  if (!requestDoc?._id) return { skipped: true, reason: "missing_request" };

  const proj = buildTrackingProjection(requestDoc, { maskPii: true });
  const tr = proj.tracking;
  const sig = buildNotificationSignature({
    step: tr.step,
    status: proj.status,
    next_action_text: tr.next_action?.text,
    next_action_due_at: tr.next_action?.due_at,
    eta_at: tr.eta?.at
  });

  if (!shouldNotifyTransition(requestDoc.last_notified_signature, sig)) {
    return { skipped: true, reason: "no_material_change" };
  }

  const claimed = await BloodRequest.findOneAndUpdate(
    { _id: requestDoc._id, last_notified_signature: { $ne: sig } },
    { $set: { last_notified_signature: sig, last_notified_at: new Date() } }
  );
  if (!claimed) {
    return { skipped: true, reason: "already_notified" };
  }

  const title = tr.headline;
  const lines = [
    tr.next_action?.text,
    tr.bank_contact?.bank_name && tr.bank_contact?.phone
      ? `Call ${tr.bank_contact.bank_name}: ${tr.bank_contact.phone}`
      : null
  ].filter(Boolean);
  const message = lines.join(" ");

  const targetUserId = requestDoc.requested_by_user?._id || requestDoc.requested_by_user || requestDoc.requested_by_hospital?._id || requestDoc.requested_by_hospital || null;
  if (targetUserId) {
    try {
      await InAppNotification.create({
        user_id: targetUserId,
        type: "request_status_update",
        title,
        message,
        metadata: { requestId: String(requestDoc._id), step: tr.step, status: proj.status }
      });
    } catch (err) {
      console.error("[tracking.notify_inapp_failed]", { requestId: String(requestDoc._id), error: err.message });
    }
  }

  if (isMailerConfigured()) {
    try {
      let email = requestDoc.emergency_requester_email || null;
      if (!email && targetUserId) {
        const user = await User.findById(targetUserId).select("email");
        email = user?.email || null;
      }
      if (email) {
        await sendMail({
          to: email,
          subject: `BloodBond update: ${title}`,
          text: `${title}\n\n${message}`,
          html: `<p><strong>${title}</strong></p><p>${message}</p>`
        });
      }
    } catch (err) {
      console.error("[tracking.notify_email_failed]", { requestId: String(requestDoc._id), error: err.message });
    }
  }

  console.info("[tracking.notify_sent]", { requestId: String(requestDoc._id), step: tr.step, status: proj.status });
  return { skipped: false, signature: sig };
}
