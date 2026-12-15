import mongoose from "mongoose";

const schema = new mongoose.Schema({
  secret_hash: { type: String, required: true },
  status: { type: String, enum: ["pending", "verified", "consumed", "mismatch"], default: "pending" },
  // Number the requester typed on the form; Telegram must report the same one.
  expected_mobile: { type: String, required: true },
  start_ip: { type: String, default: null },
  verified_mobile: { type: String, default: null },
  telegram_user_id: { type: Number, default: null },
  telegram_chat_id: { type: Number, default: null },
  voice_attempts: { type: Number, default: 0 },
  expires_at: { type: Date, required: true }
}, { timestamps: true });

schema.index({ expires_at: 1 }, { expireAfterSeconds: 0 });

// Re-register so a schema edit takes effect on hot reload (otherwise the old cached schema keeps rejecting new values).
if (mongoose.models.PhoneVerification) delete mongoose.models.PhoneVerification;

export default mongoose.model("PhoneVerification", schema);
