import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import BloodBank from "@/models/BloodBank.js";
import DisasterDonorWave from "@/models/DisasterDonorWave.js";
import Donor from "@/models/Doner.js";
import User from "@/models/user.js";
import InAppNotification from "@/models/InAppNotification.js";
import { authenticateRole } from "@/lib/roleAuth.js";
import { isFeatureEnabled } from "@/lib/featureFlags.js";

export const dynamic = "force-dynamic";

export async function POST(req, { params }) {
  if (!isFeatureEnabled("disasterCommandEnabled")) {
    return NextResponse.json({ error: "Disaster Command is disabled." }, { status: 403 });
  }

  const auth = await authenticateRole(req, ["bloodbank_admin"]);
  if (!auth.success) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;
  await connectDB();

  const bank = await BloodBank.findOne({ user_id: auth.userId }).lean();
  const wave = await DisasterDonorWave.findById(id);
  if (!wave || !bank || String(wave.blood_bank_id) !== String(bank._id)) {
    return NextResponse.json({ error: "Donor wave not found for your blood bank." }, { status: 403 });
  }
  if (wave.status === "sent") return NextResponse.json({ wave });

  const donors = await Donor.find({
    blood_type: wave.blood_type,
    permanently_deferred: { $ne: true },
    current_location: {
      $near: {
        $geometry: { type: "Point", coordinates: [bank.longitude, bank.latitude] },
        $maxDistance: (wave.radius_km || 25) * 1000
      }
    }
  }, "user_id").limit(50).lean();

  const userIds = donors.map((d) => d.user_id).filter(Boolean);
  const users = userIds.length ? await User.find({ _id: { $in: userIds } }, "name").lean() : [];
  const nameByUserId = new Map(users.map((u) => [String(u._id), u.name || "Donor"]));
  const waveDonors = donors.map((d) => ({
    donor_id: d._id,
    user_id: d.user_id,
    name: nameByUserId.get(String(d.user_id)) || "Donor",
    status: "notified",
    updated_at: new Date(),
    updated_by: auth.user.email
  }));
  const names = waveDonors.map((d) => d.name);

  if (donors.length > 0) {
    await InAppNotification.insertMany(
      donors.map((d) => ({
        user_id: d.user_id,
        type: "system",
        title: `Urgent ${wave.blood_type} Donor Call (Disaster Mode)`,
        message: `${bank.name} critically needs ${wave.blood_type} donors within ${wave.radius_km || 25} km.`,
        metadata: { event_id: wave.event_id, wave_id: wave._id }
      }))
    );
  }

  wave.status = "sent";
  wave.target_count = donors.length;
  wave.notified_count = donors.length;
  wave.notified_donor_names = names;
  wave.donors = waveDonors;
  wave.approved_by = auth.user.email;
  wave.sent_at = new Date();
  await wave.save();

  return NextResponse.json({ wave });
}
