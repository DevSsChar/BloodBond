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
    donationImpactEmailsEnabled: parseBoolean(process.env.FEATURE_DONATION_IMPACT_EMAILS, true)
  };
}

export function isFeatureEnabled(flagName) {
  const flags = getFeatureFlags();
  return Boolean(flags[flagName]);
}
