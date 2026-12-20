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
  telegram_notifications_enabled: { type: Boolean, default: true },
  // Platelet Surge Mode / Apheresis centre readiness
  has_apheresis_machine: { type: Boolean, default: false },
  apheresis_slots_free: { type: Number, default: 0, min: 0 },
  apheresis_kits_available: { type: Number, default: 0, min: 0 },
  apheresis_donor_radius_km: { type: Number, default: 15, min: 1, max: 100 },
  sdp_charge_inr: { type: Number, default: null, min: 0, max: 11000 },
  // Optional per-blood-group safety reserve floor used by Disaster Mode allocation
  safety_stock: { type: Map, of: Number, default: {} }
});

export default mongoose.models.BloodBank || mongoose.model("BloodBank", bloodBankSchema);
