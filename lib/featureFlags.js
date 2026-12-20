const parseBoolean = (value, fallback = false) => {
  if (typeof value === "undefined") return fallback;
  return String(value).toLowerCase() === "true";
};

export function getFeatureFlags() {
  return {
    birthdayRemindersEnabled: parseBoolean(process.env.FEATURE_BIRTHDAY_REMINDERS, true),
    emergencyAutoReplacementEnabled: parseBoolean(process.env.FEATURE_EMERGENCY_AUTO_REPLACEMENT, true),
    strictInventoryGateEnabled: parseBoolean(process.env.FEATURE_STRICT_INVENTORY_GATE, true),
    stockNudgesEnabled: parseBoolean(process.env.FEATURE_STOCK_NUDGES, true),
    stockFreshnessUiEnabled: parseBoolean(process.env.FEATURE_STOCK_FRESHNESS_UI, true),
    donationImpactEmailsEnabled: parseBoolean(process.env.FEATURE_DONATION_IMPACT_EMAILS, true),
    // Off by default until bank and hospital accounts are verified.
    nearExpiryExchangeEnabled: parseBoolean(process.env.FEATURE_NEAR_EXPIRY_EXCHANGE, false),
    // Off by default: needs OPENAI_API_KEY and TELEGRAM_BOT_USERNAME to be configured first.
    emergencyVerificationEnabled: parseBoolean(process.env.FEATURE_EMERGENCY_VERIFICATION, false),
    // Off by default: consent records, the donor access audit log and the required consent box at donor sign-up.
    consentEnabled: parseBoolean(process.env.FEATURE_CONSENT, false),
    // Off by default: the public eligibility checker, saved results for donors and the reminder cron.
    eligibilityCheckerEnabled: parseBoolean(process.env.FEATURE_ELIGIBILITY_CHECK, false),
    // Off by default: hides donor details from families, hospitals and the public tracking page, and enables the donor message relay.
    donorMaskingEnabled: parseBoolean(process.env.FEATURE_DONOR_MASKING, false),
    // Off by default: platelet surge mode (RDP/SDP stock-first search, apheresis centre matching, NBTC 2017 donor waves, Rs. 11,000 SDP cap).
    plateletSurgeEnabled: parseBoolean(process.env.FEATURE_PLATELET_SURGE, false),
    // Off by default: beta Disaster Command Dashboard behind 3-check central control gate.
    disasterCommandEnabled: parseBoolean(process.env.FEATURE_DISASTER_COMMAND, false),
    // Off by default: intuitive family-facing request tracking (step bar, next action, ETA, share link, change-only notifications).
    intuitiveTrackingEnabled: parseBoolean(process.env.FEATURE_INTUITIVE_TRACKING, false)
  };
}

export function isFeatureEnabled(flagName) {
  const flags = getFeatureFlags();
  return Boolean(flags[flagName]);
}
