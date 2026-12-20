import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import BloodBank from "@/models/BloodBank.js";
import HospitalProfile from "@/models/HospitalProfile.js";
import DisasterDonorWave from "@/models/DisasterDonorWave.js";
import InAppNotification from "@/models/InAppNotification.js";
import { authenticateRole } from "@/lib/roleAuth.js";
import { isFeatureEnabled } from "@/lib/featureFlags.js";

export const dynamic = "force-dynamic";

const ALLOWED_STATUSES = ["arrived", "donated", "no_show"];

// Hospital updates donor arrival/donation status and automatically notifies the blood bank.
export async function POST(req, { params }) {
  if (!isFeatureEnabled("disasterCommandEnabled")) {
    return NextResponse.json({ error: "Disaster Command is disabled." }, { status: 403 });
  }

  const auth = await authenticateRole(req, ["hospital"]);
  if (!auth.success) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;
  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const donorName = typeof body?.donor_name === "string" ? body.donor_name.trim() : "";
  const status = body?.status;
  if (!donorName || !ALLOWED_STATUSES.includes(status)) {
    return NextResponse.json(
      { error: "donor_name and valid status (arrived, donated, no_show) are required." },
      { status: 400 }
    );
  }

  await connectDB();
  const [hospital, wave] = await Promise.all([
    HospitalProfile.findOne({ user_id: auth.userId }).lean(),
    DisasterDonorWave.findById(id)
  ]);

  if (!hospital || !wave) {
    return NextResponse.json({ error: "Hospital profile or donor wave not found." }, { status: 404 });
  }

  const entry = (wave.donors || []).find((d) => d.name === donorName);
  if (!entry) {
    return NextResponse.json({ error: "Donor not found on this wave." }, { status: 404 });
  }

  entry.status = status;
  entry.updated_at = new Date();
  entry.updated_by = hospital.name;
  await wave.save();

  // Notify the blood bank that sent the donor wave
  const bank = await BloodBank.findById(wave.blood_bank_id, "user_id name").lean();
  if (bank?.user_id) {
    await InAppNotification.create({
      user_id: bank.user_id,
      type: "system",
      title: `Donor Wave Update: ${wave.blood_type} (${status.replace("_", " ").toUpperCase()})`,
      message: `${hospital.name} marked donor ${entry.name} as ${status.replace("_", " ")} for your ${wave.blood_type} disaster wave.`,
      metadata: { event_id: wave.event_id, wave_id: wave._id, donor_status: status }
    });
  }

  return NextResponse.json({ wave });
}
