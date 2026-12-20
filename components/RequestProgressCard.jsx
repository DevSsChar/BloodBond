"use client";
import React, { useState } from "react";
import { Phone, Share2, Copy, Clock, Building2, Check, X } from "lucide-react";
import { getTrackingStrings } from "@/lib/requestTrackingI18n";

function formatEta(eta, t) {
  if (!eta) return t.eta_unavailable;
  if (eta.source === "completed") return t.eta_completed;
  if (eta.source === "none" || eta.minutes_remaining === null || eta.minutes_remaining === undefined) {
    return t.eta_unavailable;
  }
  if (eta.is_overdue) return t.eta_ready_in({ minutes: 0 });
  return t.eta_ready_in({ minutes: eta.minutes_remaining });
}

export default function RequestProgressCard({ request, allowShare = false }) {
  const tr = request?.tracking;
  const [shareUrl, setShareUrl] = useState(null);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareMsg, setShareMsg] = useState("");
  const [hasActiveShare, setHasActiveShare] = useState(Boolean(tr?.has_active_share));

  if (!tr) return null;
  const t = getTrackingStrings(tr.language);
  const isFamilyAction = tr.next_action?.owner === "family" && tr.state !== "completed";
  const isRejected = tr.state === "rejected";
  const isCompleted = tr.state === "completed";

  const barColor = isRejected
    ? "bg-red-500"
    : isCompleted
      ? "bg-emerald-600"
      : tr.state === "shortage"
        ? "bg-orange-500"
        : "bg-[#ef4444]";

  const createShare = async () => {
    setShareBusy(true);
    setShareMsg("");
    try {
      const res = await fetch(`/api/requests/${request._id}/share`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not create share link");
      setShareUrl(data.share_url);
      setHasActiveShare(true);
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(data.share_url);
        setShareMsg(t.share_copied);
      }
    } catch (err) {
      setShareMsg(err.message);
    } finally {
      setShareBusy(false);
    }
  };

  const copyShare = async () => {
    if (!shareUrl) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: tr.headline, text: tr.next_action?.text || "", url: shareUrl });
        return;
      } catch {
        // Fallback to clipboard copy if user cancels or share fails.
      }
    }
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(shareUrl);
      setShareMsg(t.share_copied);
    }
  };

  const revokeShare = async () => {
    setShareBusy(true);
    setShareMsg("");
    try {
      const res = await fetch(`/api/requests/${request._id}/share`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Could not revoke link");
      }
      setShareUrl(null);
      setHasActiveShare(false);
      setShareMsg("Share link revoked");
    } catch (err) {
      setShareMsg(err.message);
    } finally {
      setShareBusy(false);
    }
  };

  return (
    <div className="bg-[var(--card-background)] rounded-xl border border-[var(--border-color)] p-5 space-y-4">
      {/* One line, one bar */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-base sm:text-lg font-semibold text-[var(--text-primary)]">{tr.headline}</p>
          <span className="text-xs font-medium px-2 py-1 rounded bg-gray-100 dark:bg-gray-800 text-[var(--text-primary)]">
            {request.blood_type} · {request.units_required} unit{request.units_required === 1 ? "" : "s"}
          </span>
        </div>
        <div
          className="w-full h-2.5 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden"
          role="progressbar"
          aria-valuenow={tr.progress_percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={tr.headline}
        >
          <div className={`h-full transition-all duration-300 ${barColor}`} style={{ width: `${tr.progress_percent}%` }} />
        </div>
      </div>

      {/* Next action */}
      {tr.next_action?.text && (
        <div
          className={`rounded-lg border p-3.5 ${
            isFamilyAction
              ? "bg-amber-50 border-amber-300 text-amber-950 dark:bg-amber-900/20 dark:border-amber-700 dark:text-amber-100"
              : isCompleted
                ? "bg-emerald-50 border-emerald-200 text-emerald-950 dark:bg-emerald-900/20 dark:border-emerald-700 dark:text-emerald-100"
                : isRejected
                  ? "bg-red-50 border-red-200 text-red-950 dark:bg-red-900/20 dark:border-red-700 dark:text-red-100"
                  : "bg-blue-50 border-blue-200 text-blue-950 dark:bg-blue-900/20 dark:border-blue-800 dark:text-blue-100"
          }`}
        >
          <p className="text-xs font-semibold uppercase tracking-wide opacity-80 mb-1">{t.next_action_label}</p>
          <p className="text-sm font-medium">{tr.next_action.text}</p>
        </div>
      )}

      {/* Time estimate & bank contact */}
      <div className="grid sm:grid-cols-2 gap-3 text-sm text-[var(--text-secondary)]">
        <div className="flex items-start gap-2">
          <Clock className="w-4 h-4 mt-0.5 shrink-0" />
          <div>
            <p className="font-medium text-[var(--text-primary)]">{formatEta(tr.eta, t)}</p>
            {tr.updated_at && (
              <p className="text-xs">
                {t.updated_label}: {new Date(tr.updated_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-start gap-2">
          <Building2 className="w-4 h-4 mt-0.5 shrink-0" />
          <div>
            <p className="font-medium text-[var(--text-primary)]">{tr.bank_contact?.bank_name || "Blood Bank"}</p>
            {tr.bank_contact?.phone && <p className="text-xs">{tr.bank_contact.phone}</p>}
          </div>
        </div>
      </div>

      {/* Actions: one-tap Call + optional Share */}
      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-color)]">
        {tr.bank_contact?.tel_href && (
          <a
            href={tr.bank_contact.tel_href}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg bg-[#ef4444] text-white text-sm font-medium hover:bg-[#ef4444]/90"
          >
            <Phone className="w-4 h-4" />
            {t.call_bank}
          </a>
        )}

        {allowShare && !shareUrl && (
          <button
            type="button"
            onClick={createShare}
            disabled={shareBusy}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg border border-[var(--border-color)] text-[var(--text-primary)] text-sm font-medium hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50"
          >
            <Share2 className="w-4 h-4" />
            {hasActiveShare ? "New share link" : t.create_share_link}
          </button>
        )}

        {allowShare && shareUrl && (
          <button
            type="button"
            onClick={copyShare}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg border border-[var(--border-color)] text-[var(--text-primary)] text-sm font-medium hover:bg-gray-50 dark:hover:bg-gray-800"
          >
            <Copy className="w-4 h-4" />
            {t.copy_share_link}
          </button>
        )}

        {allowShare && (shareUrl || hasActiveShare) && (
          <button
            type="button"
            onClick={revokeShare}
            disabled={shareBusy}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 rounded-lg text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50"
          >
            <X className="w-3.5 h-3.5" />
            {t.revoke_share_link}
          </button>
        )}
      </div>

      {shareUrl && (
        <div className="text-xs bg-gray-50 dark:bg-gray-800/60 border border-[var(--border-color)] rounded p-2.5 break-all">
          <p className="text-[var(--text-secondary)] mb-1">{t.share_hint}</p>
          <span className="font-mono text-[var(--text-primary)]">{shareUrl}</span>
        </div>
      )}

      {shareMsg && (
        <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1" role="status">
          <Check className="w-3.5 h-3.5" />
          {shareMsg}
        </p>
      )}
    </div>
  );
}
