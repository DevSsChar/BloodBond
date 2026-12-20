import mongoose from "mongoose";

const schema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  username: { type: String, required: true, trim: true },
  otp_hash: { type: String, required: true },
  attempts: { type: Number, default: 0 },
  last_sent_at: { type: Date, required: true },
  expires_at: { type: Date, required: true }
});

schema.index({ expires_at: 1 }, { expireAfterSeconds: 0 });

export default mongoose.models.DisasterBetaOtp || mongoose.model("DisasterBetaOtp", schema);
