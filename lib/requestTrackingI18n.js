// Pure dictionary for intuitive request tracking copy.
// v1 ships English ("en") only; add new locale entries here without touching business logic.

export const SUPPORTED_LANGS = ["en"];
export const DEFAULT_LANG = "en";

export const TRACKING_STRINGS = {
  en: {
    step_x_of_y: ({ step, total, label }) => `Step ${step} of ${total}: ${label}`,
    step_labels: {
      1: "Request received",
      2: "Bank confirmed — sample needed",
      3: "Cross-match in progress",
      4: "Ready for pickup",
      5: "Completed and issued"
    },
    shortage_label: "Shortage — coordinating donor",
    rejected_label: "Request declined",
    default_next_actions: {
      1: {
        owner: "bank",
        text: ({ bankName }) => `Waiting for ${bankName} to review your request.`
      },
      2: {
        owner: "family",
        text: ({ bankName, deadline }) =>
          deadline
            ? `Send the patient's sample to ${bankName} by ${deadline}.`
            : `Send the patient's sample to ${bankName} as soon as possible.`
      },
      3: {
        owner: "bank",
        text: ({ bankName }) => `${bankName} is cross-matching compatible units for the patient.`
      },
      4: {
        owner: "family",
        text: ({ bankName }) => `Visit ${bankName} with the patient's request slip to collect the blood.`
      },
      5: {
        owner: "none",
        text: () => "No further action needed. The blood request has been completed."
      },
      shortage: {
        owner: "bank",
        text: ({ bankName }) =>
          `${bankName} is arranging a replacement donor. Keep your phone reachable.`
      },
      rejected: {
        owner: "family",
        text: () => "Please call the bank for details or contact another nearby blood bank."
      }
    },
    eta_ready_in: ({ minutes }) => {
      if (minutes <= 0) return "Due now";
      if (minutes < 60) return `Est. ${minutes} min remaining`;
      const hrs = Math.floor(minutes / 60);
      const mins = minutes % 60;
      return mins > 0 ? `Est. ${hrs}h ${mins}m remaining` : `Est. ${hrs}h remaining`;
    },
    eta_completed: "Completed",
    eta_unavailable: "Time estimate unavailable",
    call_bank: "Call the bank",
    create_share_link: "Create share link",
    copy_share_link: "Copy share link",
    revoke_share_link: "Revoke link",
    share_copied: "Share link copied",
    contact_label: "Bank contact",
    next_action_label: "Next action",
    updated_label: "Updated",
    share_hint: "Share this read-only link with relatives so everyone can follow updates."
  }
};

export function normalizeLang(raw) {
  if (typeof raw !== "string") return DEFAULT_LANG;
  const code = raw.trim().toLowerCase().slice(0, 2);
  return SUPPORTED_LANGS.includes(code) ? code : DEFAULT_LANG;
}

export function getTrackingStrings(lang) {
  return TRACKING_STRINGS[normalizeLang(lang)] || TRACKING_STRINGS[DEFAULT_LANG];
}
