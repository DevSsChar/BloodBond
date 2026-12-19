import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import Donor from "@/models/Doner.js";
import AuditLog from "@/models/AuditLog.js";
import { authenticateRole } from "@/lib/roleAuth.js";
import { getFeatureFlags } from "@/lib/featureFlags.js";

export const dynamic = "force-dynamic";

// Entries about the signed-in donor only: who viewed or contacted them, and their own consent changes.
// Shows the organisation's name, what happened and when. Nothing else from the log.
export async function GET(req) {
  if (!getFeatureFlags().consentEnabled) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const auth = await authenticateRole(req, ["user"]);
  if (!auth.success) return NextResponse.json({ error: auth.error }, { status: auth.status });

  await connectDB();
  const donor = await Donor.findOne({ user_id: auth.userId }).select("_id").lean();
  if (!donor) return NextResponse.json({ error: "Donor profile not found" }, { status: 404 });

  const rows = await AuditLog.find({ subject_donor_ids: donor._id })
    .sort({ seq: -1 })
    .limit(100)
    .select("action actor_role actor_name purpose notice_version created_at")
    .lean();

  const entries = rows.map((r) => ({
    action: r.action,
    by: r.action.startsWith("consent_") ? null : r.actor_name || "A blood bank or hospital",
    actor_role: r.action.startsWith("consent_") ? null : r.actor_role,
    purpose: r.purpose || null,
    notice_version: r.notice_version || null,
    at: r.created_at
  }));
  return NextResponse.json({ entries });
}
