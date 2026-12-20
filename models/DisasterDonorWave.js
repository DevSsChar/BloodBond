import mongoose from "mongoose";

const schema = new mongoose.Schema({
  event_id: { type: mongoose.Schema.Types.ObjectId, ref: "DisasterEvent", required: true, index: true },
  blood_bank_id: { type: mongoose.Schema.Types.ObjectId, ref: "BloodBank", required: true },
  blood_bank_name: { type: String, required: true },
  blood_type: { type: String, required: true },
  radius_km: { type: Number, default: 25, min: 1, max: 100 },
  status: { type: String, enum: ["suggested", "approved", "sent"], default: "suggested" },
  target_count: { type: Number, default: 0 },
  notified_count: { type: Number, default: 0 },
  // Display names only (no contact info) so central control / banks can see who was alerted.
  notified_donor_names: { type: [String], default: [] },
  donors: [{
    _id: false,
    donor_id: { type: mongoose.Schema.Types.ObjectId, ref: "Donor" },
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    name: { type: String, required: true },
    status: { type: String, enum: ["notified", "arrived", "donated", "no_show"], default: "notified" },
    updated_at: { type: Date, default: Date.now },
    updated_by: { type: String, default: null }
  }],
  approved_by: { type: String, default: null },
  sent_at: { type: Date, default: null }
}, { timestamps: true });

// Avoid Next.js hot-reload serving an older cached schema without donors[] / notified_donor_names[].
if (mongoose.models.DisasterDonorWave && !mongoose.models.DisasterDonorWave.schema.path("donors")) {
  delete mongoose.models.DisasterDonorWave;
}

export default mongoose.models.DisasterDonorWave || mongoose.model("DisasterDonorWave", schema);
