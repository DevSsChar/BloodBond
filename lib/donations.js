import Donation from "@/models/Donation.js";
import Donor from "@/models/Doner.js";
import User from "@/models/user.js";
import BloodBank from "@/models/BloodBank.js";
import BloodInventory from "@/models/BloodInventory.js";
import ScheduledEmail from "@/models/ScheduledEmail.js";
import InAppNotification from "@/models/InAppNotification.js";
import { getFeatureFlags } from "@/lib/featureFlags.js";
import {
  computeNextEligibleAt,
  computeThankYouSendAt,
  cooldownError,
  getCooldownStatus,
  eligibilityGapDays,
  formatAuditDateTime
} from "@/lib/donorEligibility.js";
import {
  PLATELET_STORAGE_NOTE,
  SDP_DONOR_GAP_HOURS,
  defaultExpiryForComponent,
  isApheresisEligible,
  isPlateletComponent,
  normalizeComponent
} from "@/lib/platelets.js";
import { isMailerConfigured, sendMail } from "@/lib/mailer.js";
import { syncUnitsReportedFromInventory } from "@/lib/bloodbankStock.js";
import { enqueueInventoryNudge } from "@/lib/inventoryNudge.js";

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function resolveDonorAndUser({ donorUserId, donorProfileId }) {
  let donorProfile = null;
  let user = null;

  if (donorProfileId) {
    donorProfile = await Donor.findById(donorProfileId);
    if (donorProfile?.user_id) {
      user = await User.findById(donorProfile.user_id);
    }
  }

  if (!user && donorUserId) {
    user = await User.findById(donorUserId);
    if (user) {
      donorProfile = await Donor.findOne({ user_id: user._id });
    } else {
      // Fallback in case a caller passed Donor._id in donorUserId
      donorProfile = await Donor.findById(donorUserId);
      if (donorProfile?.user_id) {
        user = await User.findById(donorProfile.user_id);
      }
    }
  }

  return { user, donorProfile };
}

export async function resolveBloodBank({ bloodbankId, bloodbankUserId }) {
  const candidates = [bloodbankId, bloodbankUserId].filter(Boolean);
  for (const id of candidates) {
    const bank = await BloodBank.findOne({ $or: [{ _id: id }, { user_id: id }] });
    if (bank) return bank;
  }
  return null;
}

function buildThankYouContent({ donorName, bloodBankName, bloodType, units, donatedAt, nextEligibleAt, eligibilityDays }) {
  const donatedLabel = formatAuditDateTime(donatedAt);
  const eligibleLabel = formatAuditDateTime(nextEligibleAt);
  const safeName = donorName || "Donor";
  const bankLabel = bloodBankName || "our partner blood bank";

  const subject = "Thank you for donating blood — BloodBond";
  const text = [
    `Hi ${safeName},`,
    "",
    `Thank you for donating ${units} unit(s) of ${bloodType} blood at ${bankLabel} on ${donatedLabel}.`,
    "Your donation will be used to save lives and support patients in critical need.",
    "",
    `Recovery interval (${eligibilityDays} days): you will next be eligible to donate on ${eligibleLabel}.`,
    "",
    "Thank you for being a life-saving part of BloodBond."
  ].join("\n");

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#111827;line-height:1.6">
      <h2 style="color:#dc2626;margin-top:0">Thank you for donating blood</h2>
      <p>Hi ${escapeHtml(safeName)},</p>
      <p>
        Thank you for donating <strong>${units} unit(s)</strong> of <strong>${escapeHtml(bloodType)}</strong> blood
        at <strong>${escapeHtml(bankLabel)}</strong> on <strong>${escapeHtml(donatedLabel)}</strong>.
      </p>
      <p>
        Your donation will be used to save lives and support patients in critical need.
      </p>
      <p style="background:#fef2f2;border-left:4px solid #dc2626;padding:12px 14px;border-radius:4px">
        <strong>Next eligible date (${eligibilityDays}-day interval):</strong> ${escapeHtml(eligibleLabel)}
      </p>
      <p style="color:#6b7280;font-size:13px;margin-top:24px">
        Thank you for being a life-saving part of BloodBond.
      </p>
    </div>
  `.trim();

  return { subject, text, html };
}

function buildEligibilityContent({ donorName, donatedAt, nextEligibleAt, eligibilityDays }) {
  const donatedLabel = formatAuditDateTime(donatedAt);
  const eligibleLabel = formatAuditDateTime(nextEligibleAt);
  const safeName = donorName || "Donor";

  const subject = "You are eligible to donate blood again — BloodBond";
  const text = [
    `Hi ${safeName},`,
    "",
    `Your ${eligibilityDays}-day recovery period since your donation on ${donatedLabel} is now complete (eligible as of ${eligibleLabel}).`,
    "Whenever you are healthy and ready, you can register for a nearby blood donation drive or respond to requests on BloodBond.",
    "",
    "Thank you for helping save lives!"
  ].join("\n");

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#111827;line-height:1.6">
      <h2 style="color:#dc2626;margin-top:0">You are eligible to donate again</h2>
      <p>Hi ${escapeHtml(safeName)},</p>
      <p>
        Your <strong>${eligibilityDays}-day</strong> recovery period since your donation on
        <strong>${escapeHtml(donatedLabel)}</strong> is complete as of <strong>${escapeHtml(eligibleLabel)}</strong>.
      </p>
      <p>
        Whenever you feel ready and well, we would love to welcome you at a nearby donation drive on BloodBond.
      </p>
      <p style="color:#6b7280;font-size:13px;margin-top:24px">
        Thank you for continuing to save lives with BloodBond.
      </p>
    </div>
  `.trim();

  return { subject, text, html };
}

async function queueDonationEmails({ user, donorProfile, donation, bloodBank }) {
  if (!getFeatureFlags().donationImpactEmailsEnabled) return 0;
  if (!user?.email) return 0;

  const thankYouAt = computeThankYouSendAt(donation.donated_at);
  const thankYouContent = buildThankYouContent({
    donorName: user.name,
    bloodBankName: bloodBank?.name,
    bloodType: donation.blood_type,
    units: donation.units_donated,
    donatedAt: donation.donated_at,
    nextEligibleAt: donation.next_eligible_at,
    eligibilityDays: donation.eligibility_days
  });
  const eligibilityContent = buildEligibilityContent({
    donorName: user.name,
    donatedAt: donation.donated_at,
    nextEligibleAt: donation.next_eligible_at,
    eligibilityDays: donation.eligibility_days
  });

  const jobs = [
    {
      kind: "donation_thank_you",
      scheduled_for: thankYouAt,
      ...thankYouContent
    },
    {
      kind: "eligibility_reminder",
      scheduled_for: donation.next_eligible_at,
      ...eligibilityContent
    }
  ];

  let queued = 0;
  for (const job of jobs) {
    const res = await ScheduledEmail.updateOne(
      { donation_id: donation._id, kind: job.kind },
      {
        $setOnInsert: {
          user_id: user._id,
          donor_id: donorProfile?._id || null,
          donation_id: donation._id,
          to_email: user.email,
          kind: job.kind,
          subject: job.subject,
          text: job.text,
          html: job.html,
          scheduled_for: job.scheduled_for,
          status: "pending"
        }
      },
      { upsert: true }
    );
    if (res.upsertedCount > 0) queued += 1;
  }

  return queued;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Rejects (409) a donation that falls inside the recovery window of another donation
 * (before or after it, so backdated entries are checked too). Also covers donors that only
 * have last_donation_date on their profile and no Donation rows.
 */
export async function assertDonorOutsideCooldown({ user, donorProfile, donatedAt, eligibilityDays }) {
  const windowMs = eligibilityDays * DAY_MS;
  const conflict = await Donation.findOne({
    donor_id: user._id,
    donated_at: {
      $gt: new Date(donatedAt.getTime() - windowMs),
      $lt: new Date(donatedAt.getTime() + windowMs)
    }
  }).sort({ donated_at: -1 });

  if (conflict) {
    const nextEligibleAt = computeNextEligibleAt(conflict.donated_at, donorProfile?.gender || null);
    throw cooldownError({
      nextEligibleAt,
      daysRemaining: Math.max(1, Math.ceil((nextEligibleAt.getTime() - donatedAt.getTime()) / DAY_MS))
    });
  }

  if (donorProfile?.last_donation_date && new Date(donorProfile.last_donation_date) <= donatedAt) {
    // Only the gap after the previous donation counts here. A date set by the eligibility checker is the donor's
    // own answer, and the blood bank's doctor decides on the day, so it must not stop a donation being recorded.
    const status = getCooldownStatus(
      { gender: donorProfile.gender, last_donation_date: donorProfile.last_donation_date },
      donatedAt
    );
    if (status.inCooldown) throw cooldownError(status);
  }
}

export async function recordCompletedDonation({
  donorUserId = null,
  donorProfileId = null,
  bloodbankId = null,
  bloodbankUserId = null,
  bloodType = null,
  unitsDonated = 1,
  donatedAt = null,
  recordedByUserId = null,
  source = "walk_in",
  sourceId = null,
  addToInventory = false,
  inventoryExpiryDate = null,
  component = "whole_blood",
  plateletCountPreCheck = null,
  hemoglobinPreCheck = null,
  medicationCheckPassed = null
}) {
  if (source && sourceId) {
    const existing = await Donation.findOne({ source, source_id: sourceId });
    if (existing) {
      return { alreadyRecorded: true, donation: existing, scheduledEmailsCount: 0 };
    }
  }

  const normalizedComponent = normalizeComponent(component) || "whole_blood";
  const isSdp = normalizedComponent === "sdp";

  const { user, donorProfile } = await resolveDonorAndUser({ donorUserId, donorProfileId });
  if (!user) {
    const err = new Error("Donor user not found");
    err.statusCode = 404;
    throw err;
  }

  const bloodBank = await resolveBloodBank({ bloodbankId, bloodbankUserId });
  const resolvedBloodType = bloodType || donorProfile?.blood_type;
  if (!resolvedBloodType) {
    const err = new Error("Blood type is required to record donation");
    err.statusCode = 400;
    throw err;
  }

  const units = Math.max(1, Math.floor(Number(unitsDonated) || 1));
  const recordedAt = new Date();
  const effectiveDonatedAt = donatedAt ? new Date(donatedAt) : recordedAt;
  if (Number.isNaN(effectiveDonatedAt.getTime())) {
    const err = new Error("Invalid donated_at timestamp");
    err.statusCode = 400;
    throw err;
  }

  let eligibilityDays;
  let nextEligibleAt;

  if (isSdp) {
    const yearAgo = new Date(effectiveDonatedAt.getTime() - 365 * DAY_MS);
    const recentSdp = await Donation.find({
      donor_id: user._id,
      component: "sdp",
      donated_at: { $gte: yearAgo, $lte: effectiveDonatedAt }
    }).sort({ donated_at: -1 });
    const lastWb = await Donation.findOne({
      donor_id: user._id,
      component: { $ne: "sdp" },
      donated_at: { $lte: effectiveDonatedAt }
    }).sort({ donated_at: -1 });

    const eligibility = isApheresisEligible(
      donorProfile || { age: 25, weight: 60 },
      {
        lastApheresisAt: recentSdp[0]?.donated_at || donorProfile?.last_apheresis_at || null,
        apheresisDatesLastYear: recentSdp.map((d) => d.donated_at),
        lastWholeBloodAt: lastWb?.donated_at || donorProfile?.last_donation_date || null,
        hemoglobin: hemoglobinPreCheck,
        medsCheckPassed: medicationCheckPassed
      },
      effectiveDonatedAt
    );

    if (!eligibility.eligible) {
      const err = new Error(eligibility.reasons.join("; "));
      err.statusCode = 409;
      err.code = "APHERESIS_INELIGIBLE";
      err.nextEligibleAt = eligibility.nextEligibleAt;
      throw err;
    }

    eligibilityDays = Math.ceil(SDP_DONOR_GAP_HOURS / 24);
    nextEligibleAt = new Date(effectiveDonatedAt.getTime() + SDP_DONOR_GAP_HOURS * 60 * 60 * 1000);
  } else {
    eligibilityDays = eligibilityGapDays(donorProfile?.gender || null);
    nextEligibleAt = computeNextEligibleAt(effectiveDonatedAt, donorProfile?.gender || null);
    await assertDonorOutsideCooldown({ user, donorProfile, donatedAt: effectiveDonatedAt, eligibilityDays });
  }

  let donation;
  try {
    donation = await Donation.create({
      donor_id: user._id,
      donor_profile_id: donorProfile?._id || null,
      bloodbank_id: String(bloodBank?._id || bloodbankId || bloodbankUserId || "unknown"),
      bloodbank_profile_id: bloodBank?._id || null,
      blood_type: resolvedBloodType,
      component: normalizedComponent,
      units_donated: units,
      platelet_count_pre_check: plateletCountPreCheck !== null && plateletCountPreCheck !== "" ? Number(plateletCountPreCheck) : null,
      hemoglobin_pre_check: hemoglobinPreCheck !== null && hemoglobinPreCheck !== "" ? Number(hemoglobinPreCheck) : null,
      medication_check_passed: typeof medicationCheckPassed === "boolean" ? medicationCheckPassed : null,
      donation_date: effectiveDonatedAt,
      donated_at: effectiveDonatedAt,
      recorded_at: recordedAt,
      recorded_by: recordedByUserId || null,
      source,
      source_id: sourceId || null,
      eligibility_days: eligibilityDays,
      next_eligible_at: nextEligibleAt
    });
  } catch (err) {
    if (err?.code === 11000 && source && sourceId) {
      const existing = await Donation.findOne({ source, source_id: sourceId });
      if (existing) {
        return { alreadyRecorded: true, donation: existing, scheduledEmailsCount: 0 };
      }
    }
    throw err;
  }

  if (isSdp && bloodBank) {
    // Decrement one apheresis kit and slot atomically where available without blocking legacy banks that left counters at 0.
    await BloodBank.findOneAndUpdate(
      { _id: bloodBank._id, apheresis_kits_available: { $gt: 0 } },
      { $inc: { apheresis_kits_available: -1 } }
    );
    await BloodBank.findOneAndUpdate(
      { _id: bloodBank._id, apheresis_slots_free: { $gt: 0 } },
      { $inc: { apheresis_slots_free: -1 } }
    );
  }

  if (donorProfile) {
    const donatedLabel = formatAuditDateTime(effectiveDonatedAt);
    const bankLabel = bloodBank?.name || "blood bank";
    const donorSet = isSdp
      ? { last_apheresis_at: effectiveDonatedAt }
      : { last_donation_date: effectiveDonatedAt, next_eligible_at: nextEligibleAt };
    const desc = isSdp
      ? `Donated ${units} unit(s) of ${resolvedBloodType} SDP (apheresis) at ${bankLabel} (${donatedLabel})`
      : `Donated ${units} unit(s) of ${resolvedBloodType} at ${bankLabel} (${donatedLabel})`;
    await Donor.findByIdAndUpdate(donorProfile._id, {
      $inc: { total_donations: 1 },
      $set: donorSet,
      $push: {
        recent_activity: {
          $each: [
            {
              type: isSdp ? "sdp_donation_completed" : "donation_completed",
              description: desc,
              date: effectiveDonatedAt,
              details: {
                donationId: donation._id,
                component: normalizedComponent,
                source,
                sourceId,
                unitsDonated: units,
                bloodType: resolvedBloodType,
                bloodbankName: bankLabel,
                donatedAt: effectiveDonatedAt,
                recordedAt,
                eligibilityDays,
                nextEligibleAt
              }
            }
          ],
          $position: 0,
          $slice: 20
        }
      }
    });
  }

  if (addToInventory && bloodBank) {
    const effectiveExpiry = inventoryExpiryDate
      ? new Date(inventoryExpiryDate)
      : isPlateletComponent(normalizedComponent)
        ? defaultExpiryForComponent(normalizedComponent, effectiveDonatedAt)
        : null;
    if (effectiveExpiry && !Number.isNaN(effectiveExpiry.getTime()) && effectiveExpiry > new Date()) {
      await BloodInventory.create({
        bloodbank_id: bloodBank._id,
        blood_type: resolvedBloodType,
        component: normalizedComponent,
        storage_note: isPlateletComponent(normalizedComponent) ? PLATELET_STORAGE_NOTE : null,
        units_available: units,
        expiry_date: effectiveExpiry
      });
      await syncUnitsReportedFromInventory(bloodBank._id);
      enqueueInventoryNudge({
        bloodbankId: bloodBank._id,
        reason: "inventory_event",
        contextBloodType: resolvedBloodType
      }).catch((err) => console.error("inventory nudge after donation", err.message));
    }
  }

  const scheduledEmailsCount = await queueDonationEmails({
    user,
    donorProfile,
    donation,
    bloodBank
  });

  return {
    alreadyRecorded: false,
    donation,
    scheduledEmailsCount,
    eligibilityDays,
    nextEligibleAt
  };
}

export async function processDueDonationEmails(limit = 50) {
  if (!getFeatureFlags().donationImpactEmailsEnabled) {
    return { processed: 0, sent: 0, failed: 0, skippedReason: "feature_disabled" };
  }
  if (!isMailerConfigured()) {
    console.warn("processDueDonationEmails skipped: SMTP_USER and SMTP_PASS are not configured");
    return { processed: 0, sent: 0, failed: 0, skippedReason: "mailer_not_configured" };
  }

  let processed = 0;
  let sent = 0;
  let failed = 0;

  for (let i = 0; i < limit; i += 1) {
    const now = new Date();
    const job = await ScheduledEmail.findOneAndUpdate(
      { status: "pending", scheduled_for: { $lte: now } },
      { $set: { status: "processing" }, $inc: { attempts: 1 } },
      { sort: { scheduled_for: 1 }, new: true }
    );

    if (!job) break;
    processed += 1;

    try {
      const info = await sendMail({
        to: job.to_email,
        subject: job.subject,
        text: job.text,
        html: job.html
      });

      const deliveredAt = new Date();
      job.status = "sent";
      job.sent_at = deliveredAt;
      job.message_id = info?.messageId || null;
      job.last_error = null;
      await job.save();

      const notifTitle =
        job.kind === "donation_thank_you"
          ? "Thank you for donating blood!"
          : "You are eligible to donate again";
      const notifMessage =
        job.kind === "donation_thank_you"
          ? "Thank you for your recent blood donation. It will be used to save lives!"
          : "Your recovery interval is complete and you are eligible to donate blood again.";

      await InAppNotification.create({
        user_id: job.user_id,
        type: job.kind,
        title: notifTitle,
        message: notifMessage,
        send_date: deliveredAt,
        metadata: {
          donationId: job.donation_id,
          scheduledEmailId: job._id
        }
      });

      sent += 1;
    } catch (err) {
      const retry = job.attempts < 3;
      job.status = retry ? "pending" : "failed";
      job.last_error = err?.message || "Failed to send email";
      if (retry) {
        job.scheduled_for = new Date(Date.now() + 2 * 60 * 1000);
      }
      await job.save();
      failed += 1;
      console.error("ScheduledEmail delivery error:", job._id, err?.message);
    }
  }

  return { processed, sent, failed };
}
