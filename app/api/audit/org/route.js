import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import AuditLog from "@/models/AuditLog.js";
import { authenticateRole } from "@/lib/roleAuth.js";
import { getFeatureFlags } from "@/lib/featureFlags.js";

export const dynamic = "force-dynamic";

// A bank or hospital sees only the entries it made itself: what it did and how many donors, no donor details.
export async function GET(req) {
  if (!getFeatureFlags().consentEnabled) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const auth = await authenticateRole(req, ["hospital", "bloodbank_admin"]);
  if (!auth.success) return NextResponse.json({ error: auth.error }, { status: auth.status });

  await connectDB();
  const rows = await AuditLog.find({ actor_user_id: auth.userId })
    .sort({ seq: -1 })
    .limit(200)
    .select("seq action subject_donor_ids meta created_at")
    .lean();

  const entries = rows.map((r) => ({
    seq: r.seq,
    action: r.action,
    donors: r.subject_donor_ids.length,
    where: r.meta?.where || null,
    at: r.created_at
  }));
  return NextResponse.json({ entries });
}
