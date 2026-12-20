import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isFeatureEnabled } from "@/lib/featureFlags.js";
import {
  COOKIE_NAME,
  getBetaConfig,
  isAllowedBetaIdentity,
  verifyAccessToken
} from "@/lib/disasterBetaGate.js";

// Single server-side guard reused by all Phase 2 disaster API routes.
export async function requireDisasterBetaSession() {
  if (!isFeatureEnabled("disasterCommandEnabled")) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Disaster Command beta feature is disabled." }, { status: 403 })
    };
  }

  const config = getBetaConfig();
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  const session = verifyAccessToken(token, config.signingSecret);

  if (!session || !isAllowedBetaIdentity(session.username, session.email, config)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Central control beta access required (pass all 3 checks at /disaster)." },
        { status: 401 }
      )
    };
  }

  return { ok: true, session };
}
