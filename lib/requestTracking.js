// Pure domain rules for intuitive request tracking (no DB/framework imports).
import { getTrackingStrings, normalizeLang } from "./requestTrackingI18n.js";

export const TOTAL_STEPS = 5;

// Default SLA minutes remaining from the start of each step.
export const DEFAULT_STEP_MINUTES = {
  emergency: { 1: 15, 2: 30, 3: 45, 4: 20, 5: 0 },
  normal: { 1: 60, 2: 120, 3: 90, 4: 60, 5: 0 }
};

function plain(value) {
  if (value && typeof value.toObject === "function") return { ...value.toObject() };
  return value ? { ...value } : {};
}

export function normalizeTelHref(phone) {
  if (typeof phone !== "string") return null;
  const cleaned = phone.replace(/[^\d+]/g, "");
  if (cleaned.replace(/\D/g, "").length < 7) return null;
  return `tel:${cleaned}`;
}

export function resolveTrackingStep(request) {
  const r = plain(request);
  if (r.status === "rejected") return 0;
  if (r.status === "accepted" || r.issued_at) return 5;
  const explicit = Number(r.tracking_step);
  if (Number.isInteger(explicit) && explicit >= 1 && explicit <= TOTAL_STEPS) return explicit;
  if (r.status === "shortage_pending") return 3;
  if (r.bb_verification_status === "call_verified") return 2;
  return 1;
}

export function computeEta(request, step, now = new Date()) {
  const r = plain(request);
  if (r.status === "accepted" || step === 5) {
    return { at: r.fulfilled_date || r.issued_at || null, minutes_remaining: 0, is_overdue: false, source: "completed" };
  }
  if (r.status === "rejected") {
    return { at: null, minutes_remaining: null, is_overdue: false, source: "none" };
  }
  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
  if (r.eta_at) {
    const etaDate = new Date(r.eta_at);
    if (!Number.isNaN(etaDate.getTime())) {
      const mins = Math.round((etaDate.getTime() - nowMs) / 60000);
      return { at: etaDate.toISOString(), minutes_remaining: Math.max(0, mins), is_overdue: mins < 0, source: "bank_updated" };
    }
  }
  const kind = r.request_type === "normal" ? "normal" : "emergency";
  const duration = DEFAULT_STEP_MINUTES[kind][step] ?? 45;
  const anchorRaw = r.tracking_updated_at || r.requested_date || now;
  const anchorMs = new Date(anchorRaw).getTime();
  const baseMs = Number.isNaN(anchorMs) ? nowMs : anchorMs;
  const targetMs = baseMs + duration * 60000;
  const mins = Math.round((targetMs - nowMs) / 60000);
  return {
    at: new Date(targetMs).toISOString(),
    minutes_remaining: Math.max(0, mins),
    is_overdue: mins < 0,
    source: "estimated"
  };
}

function formatShortTime(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

export function resolveNextAction(request, step, bank, lang = "en") {
  const r = plain(request);
  const t = getTrackingStrings(lang);
  const bankName = bank?.name || "the blood bank";
  if (r.next_action_text && String(r.next_action_text).trim()) {
    return {
      owner: ["family", "bank", "none"].includes(r.next_action_owner) ? r.next_action_owner : "bank",
      text: String(r.next_action_text).trim(),
      due_at: r.next_action_due_at ? new Date(r.next_action_due_at).toISOString() : null
    };
  }
  if (r.status === "rejected") {
    return { owner: t.default_next_actions.rejected.owner, text: t.default_next_actions.rejected.text({ bankName }), due_at: null };
  }
  if (r.status === "shortage_pending" && step <= 3) {
    return { owner: t.default_next_actions.shortage.owner, text: t.default_next_actions.shortage.text({ bankName }), due_at: null };
  }
  const tpl = t.default_next_actions[step] || t.default_next_actions[1];
  const due = r.next_action_due_at || (step === 2 ? r.needed_by : null);
  return {
    owner: tpl.owner,
    text: tpl.text({ bankName, deadline: formatShortTime(due) }),
    due_at: due ? new Date(due).toISOString() : null
  };
}

export function resolveBankContact(bank) {
  const phone = bank?.contact_number || null;
  return {
    bank_name: bank?.name || "Blood Bank",
    address: bank?.address || null,
    phone,
    tel_href: normalizeTelHref(phone)
  };
}

// Rounds ETA into 15-minute buckets so tiny clock drift never triggers duplicate alerts.
export function buildNotificationSignature({ step, status, next_action_text, next_action_due_at, eta_at }) {
  const bucket = eta_at && !Number.isNaN(new Date(eta_at).getTime())
    ? Math.floor(new Date(eta_at).getTime() / (15 * 60 * 1000))
    : "none";
  return [
    status || "pending",
    step ?? 0,
    String(next_action_text || "").trim().toLowerCase(),
    next_action_due_at ? new Date(next_action_due_at).toISOString() : "none",
    bucket
  ].join("|");
}

export function shouldNotifyTransition(previousSignature, nextSignature) {
  return Boolean(nextSignature) && previousSignature !== nextSignature;
}

function maskedDonor(donorRef) {
  if (!donorRef) return null;
  const bloodType = typeof donorRef === "object" && donorRef.blood_type ? donorRef.blood_type : null;
  return { confirmed: true, blood_type: bloodType };
}

export function buildTrackingProjection(request, { lang = null, maskPii = true, now = new Date() } = {}) {
  const r = plain(request);
  const bank = r.bloodbank_id && typeof r.bloodbank_id === "object" ? r.bloodbank_id : null;
  const effectiveLang = normalizeLang(lang || r.preferred_language || "en");
  const t = getTrackingStrings(effectiveLang);
  const step = resolveTrackingStep(r);
  const eta = computeEta(r, step, now);
  const nextAction = resolveNextAction(r, step, bank, effectiveLang);
  const bankContact = resolveBankContact(bank);

  let state = "in_progress";
  let stepLabel = t.step_labels[step] || t.step_labels[1];
  let headline = t.step_x_of_y({ step, total: TOTAL_STEPS, label: stepLabel });
  let progressPercent = Math.round((step / TOTAL_STEPS) * 100);

  if (r.status === "rejected") {
    state = "rejected";
    stepLabel = t.rejected_label;
    headline = t.rejected_label;
    progressPercent = 0;
  } else if (r.status === "accepted" || step === TOTAL_STEPS) {
    state = "completed";
    progressPercent = 100;
  } else if (r.status === "shortage_pending") {
    state = "shortage";
    stepLabel = t.shortage_label;
    headline = t.step_x_of_y({ step, total: TOTAL_STEPS, label: stepLabel });
  } else if (nextAction.owner === "family") {
    state = "action_required";
  }

  const base = maskPii
    ? {
        _id: r._id,
        blood_type: r.blood_type,
        component: r.component || "whole_blood",
        needed_by: r.needed_by || null,
        charge_inr: r.charge_inr ?? null,
        transport_note: r.transport_note || null,
        issued_at: r.issued_at || null,
        units_required: r.units_required,
        request_type: r.request_type,
        status: r.status,
        requested_date: r.requested_date,
        fulfilled_date: r.fulfilled_date,
        rejection_reason: r.rejection_reason,
        replacement_assignment_status: r.replacement_assignment_status,
        replacement_donor: maskedDonor(r.replacement_donor_id || r.replacement_donor),
        bloodbank_id: bank
          ? { name: bank.name, address: bank.address, contact_number: bank.contact_number }
          : null
      }
    : { ...r };

  delete base.share_token_hash;
  delete base.last_notified_signature;

  base.tracking = {
    step,
    total_steps: TOTAL_STEPS,
    progress_percent: progressPercent,
    state,
    headline,
    step_label: stepLabel,
    next_action: nextAction,
    eta,
    bank_contact: bankContact,
    language: effectiveLang,
    updated_at: r.tracking_updated_at || r.fulfilled_date || r.requested_date || null,
    has_active_share: Boolean(
      r.share_token_hash &&
      !r.share_token_revoked_at &&
      (!r.share_token_expires_at || new Date(r.share_token_expires_at).getTime() > (now instanceof Date ? now.getTime() : new Date(now).getTime()))
    )
  };

  return base;
}
