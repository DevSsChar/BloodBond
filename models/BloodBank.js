import mongoose from "mongoose";

const bloodBankSchema = new mongoose.Schema({
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  name: { type: String, required: true },
  address: { type: String, required: true },
  latitude: { type: Number, required: true },
  longitude: { type: Number, required: true },
  contact_number: { type: String, required: true },
  telegram_auth_key_hash: { type: String, default: null },
  telegram_auth_key_prefix: { type: String, default: null },
  telegram_chat_ids: { type: [Number], default: [] },
  telegram_otp_hash: { type: String, default: null },
  telegram_otp_expires_at: { type: Date, default: null },
  telegram_otp_attempts: { type: Number, default: 0 },
  shift_times_local: { type: [String], default: ["06:00", "14:00", "22:00"] },
  timezone: { type: String, default: "Asia/Kolkata" },
  telegram_notifications_enabled: { type: Boolean, default: true }
});

export default mongoose.models.BloodBank || mongoose.model("BloodBank", bloodBankSchema);
