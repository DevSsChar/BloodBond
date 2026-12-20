import assert from "assert/strict";
import {
  generateOtp,
  getBetaConfig,
  hashOtp,
  isAllowedBetaIdentity,
  safeEqual,
  signAccessToken,
  verifyAccessToken,
  verifyAuthKey
} from "./disasterBetaGate.js";

const config = getBetaConfig({
  DISASTER_BETA_USERNAME: "bb-beta-1",
  DISASTER_BETA_EMAILS: "23it116@charusat.edu.in, 23it114@charusat.edu.in",
  DISASTER_BETA_AUTH_KEY: "test-secret-key-xyz",
  NEXTAUTH_SECRET: "test-signing-secret"
});

// Check 1: identity whitelist
assert.equal(isAllowedBetaIdentity("bb-beta-1", "23it116@charusat.edu.in", config), true);
assert.equal(isAllowedBetaIdentity("bb-beta-1", "23IT114@CHARUSAT.EDU.IN", config), true);
assert.equal(isAllowedBetaIdentity("other-user", "23it116@charusat.edu.in", config), false);
assert.equal(isAllowedBetaIdentity("bb-beta-1", "stranger@charusat.edu.in", config), false);
assert.equal(isAllowedBetaIdentity("", "", config), false);

// Check 2: OTP format & hash verification
const otp = generateOtp();
assert.match(otp, /^\d{6}$/);
const hash = hashOtp(otp, "23it116@charusat.edu.in", config.signingSecret);
assert.equal(safeEqual(hash, hashOtp(otp, "23it116@charusat.edu.in", config.signingSecret)), true);
assert.equal(safeEqual(hash, hashOtp("000000", "23it116@charusat.edu.in", config.signingSecret)), false);
assert.equal(safeEqual(hash, hashOtp(otp, "23it114@charusat.edu.in", config.signingSecret)), false);

// Check 3: auth key (fail-closed when unset)
assert.equal(verifyAuthKey("test-secret-key-xyz", ""), false);
assert.equal(verifyAuthKey("wrong-key", config.authKey), false);
assert.equal(verifyAuthKey("test-secret-key-xyz", config.authKey), true);

// Signed session token round-trip, tamper rejection & expiry
const now = 1_700_000_000_000;
const token = signAccessToken({ username: "bb-beta-1", email: "23it116@charusat.edu.in" }, config.signingSecret, 60_000, now);
const valid = verifyAccessToken(token, config.signingSecret, now + 1000);
assert.equal(valid?.username, "bb-beta-1");
assert.equal(valid?.email, "23it116@charusat.edu.in");
assert.equal(verifyAccessToken(token, config.signingSecret, now + 61_000), null);
assert.equal(verifyAccessToken(`${token}x`, config.signingSecret, now + 1000), null);

console.log("disasterBetaGate.selfcheck.js: all checks passed");
