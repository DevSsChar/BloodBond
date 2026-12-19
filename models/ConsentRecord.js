import mongoose from "mongoose";

// Current consent of one donor for one purpose. The history of changes is in the audit log.
const schema = new mongoose.Schema({
  donor_id: { type: mongoose.Schema.Types.ObjectId, ref: "Donor", required: true },
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  purpose: { type: String, enum: ["personal_data", "health_card", "camp_invites", "analytics"], required: true },
  status: { type: String, enum: ["granted", "withdrawn"], required: true },
  notice_version: { type: String, required: true },
  notice_language: { type: String, enum: ["en", "hi", "gu"], default: "en" },
  source: { type: String, enum: ["registration", "settings"], required: true },
  granted_at: { type: Date, default: null },
  withdrawn_at: { type: Date, default: null },
  // Set when the base consent (personal_data) is withdrawn. Deletion is done by hand for now.
  erasure_requested_at: { type: Date, default: null }
}, { timestamps: true });

schema.index({ donor_id: 1, purpose: 1 }, { unique: true });

export default mongoose.models.ConsentRecord || mongoose.model("ConsentRecord", schema);
