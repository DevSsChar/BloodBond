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
  approved_by: { type: String, default: null },
  sent_at: { type: Date, default: null }
}, { timestamps: true });

export default mongoose.models.DisasterDonorWave || mongoose.model("DisasterDonorWave", schema);
