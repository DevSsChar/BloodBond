import mongoose from "mongoose";

// A short message a requester sent to the donor assigned to their blood request, through BloodBond.
// Kept so a complaint can be looked into. Neither side ever sees the other's contact details.
const schema = new mongoose.Schema({
  request_id: { type: mongoose.Schema.Types.ObjectId, ref: "BloodRequest", required: true },
  from_user_id: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  donor_id: { type: mongoose.Schema.Types.ObjectId, ref: "Donor", required: true },
  text: { type: String, required: true, maxlength: 300 },
  created_at: { type: Date, default: Date.now }
}, { versionKey: false });

schema.index({ request_id: 1, created_at: -1 });

export default mongoose.models.DonorRelayMessage || mongoose.model("DonorRelayMessage", schema);
