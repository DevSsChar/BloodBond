import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import BloodBank from "@/models/BloodBank.js";
import DisasterDonorWave from "@/models/DisasterDonorWave.js";
import Donor from "@/models/Doner.js";
import User from "@/models/user.js";
import InAppNotification from "@/models/InAppNotification.js";
import { requireDisasterBetaSession } from "@/lib/disasterAuth.js";

export const dynamic = "force-dynamic";

export async function POST(_req, { params }) {
  const auth = await requireDisasterBetaSession();
  if (!auth.ok) return auth.response;

  const { id } = await params;
  await connectDB();

  const wave = await DisasterDonorWave.findById(id);
  if (!wave) return NextResponse.json({ error: "Donor wave not found." }, { status: 404 });
  if (wave.status === "sent") return NextResponse.json({ wave });

  const bank = await BloodBank.findById(wave.blood_bank_id).lean();
  let donors = [];
  if (bank) {
    donors = await Donor.find({
      blood_type: wave.blood_type,
      permanently_deferred: { $ne: true },
      current_location: {
        $near: {
          $geometry: { type: "Point", coordinates: [bank.longitude, bank.latitude] },
          $maxDistance: (wave.radius_km || 25) * 1000
        }
      }
    }, "user_id").limit(50).lean();
  }

  const userIds = donors.map((d) => d.user_id).filter(Boolean);
  const users = userIds.length ? await User.find({ _id: { $in: userIds } }, "name").lean() : [];
  const nameByUserId = new Map(users.map((u) => [String(u._id), u.name || "Donor"]));
  const waveDonors = donors.map((d) => ({
    donor_id: d._id,
    user_id: d.user_id,
    name: nameByUserId.get(String(d.user_id)) || "Donor",
    status: "notified",
    updated_at: new Date(),
    updated_by: auth.session.username
  }));
  const names = waveDonors.map((d) => d.name);

  // shortcut: uses existing InAppNotification only; SMS fallback (point 13) deferred to future scope.
  if (donors.length > 0) {
    await InAppNotification.insertMany(
      donors.map((d) => ({
        user_id: d.user_id,
        type: "system",
        title: `Urgent ${wave.blood_type} Donor Call (Disaster Mode)`,
        message: `${wave.blood_bank_name} critically needs ${wave.blood_type} donors within ${wave.radius_km || 25} km.`,
        metadata: { event_id: wave.event_id, wave_id: wave._id }
      }))
    );
  }

  wave.status = "sent";
  wave.target_count = donors.length;
  wave.notified_count = donors.length;
  wave.notified_donor_names = names;
  wave.donors = waveDonors;
  wave.approved_by = auth.session.username;
  wave.sent_at = new Date();
  await wave.save();

  return NextResponse.json({ wave });
}
