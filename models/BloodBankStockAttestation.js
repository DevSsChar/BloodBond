import mongoose from "mongoose";

const schema = new mongoose.Schema({
  bloodbank_id: { type: mongoose.Schema.Types.ObjectId, ref: "BloodBank", required: true, index: true },
  blood_type: { type: String, required: true },
  units_reported: { type: Number, required: true, min: 0, default: 0 },
  last_verified_at: { type: Date, default: null },
  last_verified_via: { type: String, enum: ["telegram", "dashboard", null], default: null }
});

schema.index({ bloodbank_id: 1, blood_type: 1 }, { unique: true });

export default mongoose.models.BloodBankStockAttestation
  || mongoose.model("BloodBankStockAttestation", schema);
