import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import Donor from "@/models/Doner.js";
import { authenticateRole } from "@/lib/roleAuth.js";
import { getFeatureFlags } from "@/lib/featureFlags.js";
import { rateLimited } from "@/lib/abuseGuard.js";
import { checkAndSave, statusForDonor, profileFromDonor } from "@/lib/eligibilityService.js";

export const dynamic = "force-dynamic";

const off = () => NextResponse.json({ error: "Not found" }, { status: 404 });

// Registered donors only, and only their own record: the donor is found from the signed-in user.
// Visitors never call this: for them the checker runs in the browser and nothing is sent.
async function ownDonor(req) {
  const auth = await authenticateRole(req, ["user"]);
  if (!auth.success) return { error: NextResponse.json({ error: auth.error }, { status: auth.status }) };
  await connectDB();
  const donor = await Donor.findOne({ user_id: auth.userId }).lean();
  if (!donor) return { error: NextResponse.json({ error: "Donor profile not found" }, { status: 404 }) };
  return { auth, donor };
}

export async function GET(req) {
  if (!getFeatureFlags().eligibilityCheckerEnabled) return off();
  const own = await ownDonor(req);
  if (own.error) return own.error;
  return NextResponse.json({
    ...(await statusForDonor(own.donor)),
    profile: profileFromDonor(own.donor)
  });
}

export async function POST(req) {
  if (!getFeatureFlags().eligibilityCheckerEnabled) return off();
  const own = await ownDonor(req);
  if (own.error) return own.error;

  const wait = await rateLimited(req, "eligibility-check", 10, 60 * 60 * 1000);
  if (wait) {
    return NextResponse.json({ error: `Too many checks. Try again in ${wait} seconds.` }, { status: 429 });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  if (body === null || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some((k) => k !== "answers" && k !== "weight")) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  try {
    const out = await checkAndSave({
      user: own.auth.user,
      donor: own.donor,
      answers: body.answers,
      weight: body.weight
    });
    if (!out.ok) return NextResponse.json({ error: out.error }, { status: 400 });
    const { result, category, eligibleFrom, reasons, notes } = out.evaluation;
    return NextResponse.json({ result, category, eligibleFrom, reasons, notes });
  } catch (err) {
    // The answers are never logged, only the error text.
    console.error("eligibility check failed:", err.message);
    return NextResponse.json({ error: "Could not save your result. Please try again." }, { status: 500 });
  }
}
