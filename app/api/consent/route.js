import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import Donor from "@/models/Doner.js";
import { authenticateRole } from "@/lib/roleAuth.js";
import { getFeatureFlags } from "@/lib/featureFlags.js";
import { rateLimited } from "@/lib/abuseGuard.js";
import { getConsents, setConsent } from "@/lib/consent.js";
import { parseConsentChange } from "@/lib/consentRules.js";
import { NOTICE_VERSION, PURPOSES } from "@/lib/consentNotices.js";

export const dynamic = "force-dynamic";

const off = () => NextResponse.json({ error: "Not found" }, { status: 404 });

// The donor's own consents only: the donor is found from the signed-in user, never from the request.
async function ownDonor(req) {
  const auth = await authenticateRole(req, ["user"]);
  if (!auth.success) return { error: NextResponse.json({ error: auth.error }, { status: auth.status }) };
  await connectDB();
  const donor = await Donor.findOne({ user_id: auth.userId }).select("_id").lean();
  if (!donor) return { error: NextResponse.json({ error: "Donor profile not found" }, { status: 404 }) };
  return { auth, donor };
}

export async function GET(req) {
  if (!getFeatureFlags().consentEnabled) return off();
  const own = await ownDonor(req);
  if (own.error) return own.error;

  const consents = await getConsents(own.donor._id);
  const view = {};
  for (const [purpose, row] of Object.entries(consents)) {
    view[purpose] = row
      ? { status: row.status, notice_version: row.notice_version, notice_language: row.notice_language, erasure_requested_at: row.erasure_requested_at }
      : null;
  }
  const needsReview = Object.keys(PURPOSES).some(
    (p) => PURPOSES[p].required && consents[p]?.status !== "granted"
  );
  return NextResponse.json({
    notice_version: NOTICE_VERSION,
    consents: view,
    needs_review: needsReview,
    grievance_email: process.env.GRIEVANCE_EMAIL || null
  });
}

export async function PUT(req) {
  if (!getFeatureFlags().consentEnabled) return off();
  const own = await ownDonor(req);
  if (own.error) return own.error;

  const wait = await rateLimited(req, "consent-change", 30, 60 * 60 * 1000);
  if (wait) {
    return NextResponse.json({ error: `Too many changes. Try again in ${wait} seconds.` }, { status: 429 });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const parsed = parseConsentChange(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  try {
    const result = await setConsent({
      donor: own.donor,
      user: own.auth.user,
      purpose: parsed.purpose,
      granted: parsed.granted,
      language: parsed.language,
      source: "settings"
    });
    return NextResponse.json({
      purpose: parsed.purpose,
      status: result.record.status,
      notice_version: result.record.notice_version,
      erasure_requested: result.erasureRequested,
      grievance_email: process.env.GRIEVANCE_EMAIL || null
    });
  } catch (err) {
    console.error("consent change failed:", err.message);
    return NextResponse.json({ error: "Could not save your consent. Please try again." }, { status: 500 });
  }
}
