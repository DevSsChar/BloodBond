import mongoose from "mongoose";

const schema = new mongoose.Schema({
  bloodbank_id: { type: mongoose.Schema.Types.ObjectId, ref: "BloodBank", required: true, index: true },
  reason: { type: String, enum: ["shift_change", "inventory_event", "stale_demand", "status_check"], required: true },
  context_blood_type: { type: String, default: null },
  hospital_request_id: { type: mongoose.Schema.Types.ObjectId, default: null },
  verification_started_at: { type: Date, required: true },
  status: { type: String, enum: ["pending", "sent", "completed", "skipped"], default: "pending" },
  telegram_message_id: { type: Number, default: null }
}, { timestamps: true });

schema.index({ bloodbank_id: 1, status: 1, createdAt: -1 });
schema.index({ bloodbank_id: 1, reason: 1, createdAt: -1 });

export default mongoose.models.InventoryNudge || mongoose.model("InventoryNudge", schema);
