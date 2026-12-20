import mongoose from "mongoose";

const donationSchema = new mongoose.Schema({
  donor_id: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  donor_profile_id: { type: mongoose.Schema.Types.ObjectId, ref: "Donor", default: null },
  bloodbank_id: { type: String, required: true },
  bloodbank_profile_id: { type: mongoose.Schema.Types.ObjectId, ref: "BloodBank", default: null },
  blood_type: { type: String, required: true },
  component: { type: String, enum: ["whole_blood", "rdp", "sdp"], default: "whole_blood" },
  units_donated: { type: Number, required: true },
  platelet_count_pre_check: { type: Number, default: null },
  hemoglobin_pre_check: { type: Number, default: null },
  medication_check_passed: { type: Boolean, default: null },
  donation_date: { type: Date, default: Date.now },
  donated_at: { type: Date, default: Date.now },
  recorded_at: { type: Date, default: Date.now },
  recorded_by: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  source: {
    type: String,
    enum: ["drive", "contact_request", "replacement_request", "walk_in"],
    default: "walk_in"
  },
  source_id: { type: mongoose.Schema.Types.ObjectId, default: null },
  eligibility_days: { type: Number, default: 120, min: 0 },
  next_eligible_at: { type: Date, default: null }
}, { timestamps: true });

donationSchema.index(
  { source: 1, source_id: 1 },
  {
    unique: true,
    partialFilterExpression: { source_id: { $type: "objectId" } }
  }
);
donationSchema.index({ donor_id: 1, donated_at: -1 });

export default mongoose.models.Donation || mongoose.model("Donation", donationSchema);
