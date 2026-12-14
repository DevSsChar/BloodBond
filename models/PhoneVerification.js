import mongoose from "mongoose";

const schema = new mongoose.Schema({
  secret_hash: { type: String, required: true },
  status: { type: String, enum: ["pending", "verified", "consumed"], default: "pending" },
  verified_mobile: { type: String, default: null },
  telegram_user_id: { type: Number, default: null },
  telegram_chat_id: { type: Number, default: null },
  ocr_attempts: { type: Number, default: 0 },
  expires_at: { type: Date, required: true }
}, { timestamps: true });

schema.index({ expires_at: 1 }, { expireAfterSeconds: 0 });

export default mongoose.models.PhoneVerification || mongoose.model("PhoneVerification", schema);
