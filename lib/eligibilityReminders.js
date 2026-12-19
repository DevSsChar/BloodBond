import connectDB from "@/db/connectDB.mjs";
import Donor from "@/models/Doner.js";
import User from "@/models/user.js";
import EligibilityCheck from "@/models/EligibilityCheck.js";
import InAppNotification from "@/models/InAppNotification.js";
import { isMailerConfigured, sendMail } from "@/lib/mailer.js";

const DAY = 86400000;
const MAX_PER_RUN = 200;
// A reminder more than this long after the date is stale and is skipped.
const STALE_AFTER_DAYS = 14;

const TITLE = "You can donate blood again";

function content(name) {
  const hello = name ? `Hello ${name},` : "Hello,";
  const text = `${hello}\n\nThe date from your BloodBond eligibility check has passed, so you may be able to donate blood again. Please check again on BloodBond before you go: a doctor at the blood centre makes the final decision on the day. Bring an ID and do not come on an empty stomach.\n\nThank you for helping.`;
  const html = `<p>${hello}</p><p>The date from your BloodBond eligibility check has passed, so you may be able to donate blood again. Please check again on BloodBond before you go: a doctor at the blood centre makes the final decision on the day. Bring an ID and do not come on an empty stomach.</p><p>Thank you for helping.</p>`;
  return { text, html };
}

/**
 * Sends one "you can donate again" reminder for each saved deferral whose date has passed.
 * Each check is claimed first (reminder_sent_at set) so two runs never send twice; a failed email puts the claim back.
 * Reminders are not tied to consent: they are the donor's own saved result.
 */
export async function runEligibilityReminders(now = new Date()) {
  await connectDB();
  const out = { claimed: 0, sent: 0, skipped: 0, failed: 0 };
  const mailerReady = isMailerConfigured();
  const staleBefore = new Date(now.getTime() - STALE_AFTER_DAYS * DAY);

  for (let i = 0; i < MAX_PER_RUN; i += 1) {
    const check = await EligibilityCheck.findOneAndUpdate(
      {
        result: "deferred",
        category: { $ne: "last_donation" }, // the existing post-donation reminder covers that one
        eligible_from: { $lte: now },
        reminder_sent_at: null
      },
      { $set: { reminder_sent_at: now } },
      { sort: { eligible_from: 1 }, new: true }
    );
    if (!check) break;
    out.claimed += 1;

    const [donor, user] = await Promise.all([
      Donor.findById(check.donor_id).lean(),
      User.findById(check.user_id).lean()
    ]);
    const stillFree =
      donor && !donor.permanently_deferred && (!donor.next_eligible_at || new Date(donor.next_eligible_at) <= now);
    if (!stillFree || !user || check.eligible_from < staleBefore) {
      out.skipped += 1;
      continue;
    }

    await InAppNotification.create({
      user_id: user._id,
      type: "eligibility_reminder",
      title: TITLE,
      message: "The date from your eligibility check has passed. Check again before you go to donate.",
      send_date: now
    });

    if (mailerReady && user.email) {
      try {
        const { text, html } = content(user.name);
        await sendMail({ to: user.email, subject: TITLE, text, html });
        out.sent += 1;
      } catch (err) {
        console.error("eligibility reminder email failed:", err?.message);
        out.failed += 1;
      }
    } else {
      out.skipped += 1;
    }
  }
  return out;
}
