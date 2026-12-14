import mongoose from "mongoose";

const schema = new mongoose.Schema({
  image: { type: Buffer, required: true },
  mime: { type: String, required: true },
  verification_id: { type: mongoose.Schema.Types.ObjectId, ref: "PhoneVerification", required: true },
  ocr_raw: { type: Object, default: null },
  request_id: { type: mongoose.Schema.Types.ObjectId, ref: "BloodRequest", default: null },
  // Set only while the slip is unattached; cleared once a request owns it.
  expires_at: { type: Date, default: null }
}, { timestamps: true });

schema.index({ expires_at: 1 }, { expireAfterSeconds: 0 });

export default mongoose.models.EmergencySlip || mongoose.model("EmergencySlip", schema);
