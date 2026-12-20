import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { isFeatureEnabled } from "@/lib/featureFlags.js";
import { isMailerConfigured } from "@/lib/mailer.js";
import {
  COOKIE_NAME,
  getBetaConfig,
  isAllowedBetaIdentity,
  verifyAccessToken
} from "@/lib/disasterBetaGate.js";

export const dynamic = "force-dynamic";

export async function GET() {
  const enabled = isFeatureEnabled("disasterCommandEnabled");
  const config = getBetaConfig();
  const base = {
    enabled,
    authorized: false,
    mailerConfigured: isMailerConfigured(),
    authKeyConfigured: Boolean(config.authKey)
  };

  if (!enabled) return NextResponse.json(base);

  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  const session = verifyAccessToken(token, config.signingSecret);

  if (!session || !isAllowedBetaIdentity(session.username, session.email, config)) {
    return NextResponse.json(base);
  }

  return NextResponse.json({
    ...base,
    authorized: true,
    username: session.username,
    email: session.email,
    expiresAt: new Date(session.exp).toISOString()
  });
}
