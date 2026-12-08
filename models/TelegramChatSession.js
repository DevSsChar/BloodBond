import mongoose from "mongoose";

const schema = new mongoose.Schema({
  chat_id: { type: Number, required: true, unique: true },
  bloodbank_id: { type: mongoose.Schema.Types.ObjectId, ref: "BloodBank", default: null },
  nudge_id: { type: mongoose.Schema.Types.ObjectId, ref: "InventoryNudge", default: null },
  step: {
    type: String,
    enum: [
      "idle",
      "await_key",
      "await_otp",
      "pick_type",
      "choose_change",
      "decrease_lots",
      "add_units",
      "await_expiry",
      "adjust_units"
    ],
    default: "idle"
  },
  pending_key: { type: String, default: null },
  pending_blood_type: { type: String, default: null },
  draft_units_by_type: { type: Object, default: {} }
}, { timestamps: true });

if (mongoose.models.TelegramChatSession) {
  delete mongoose.models.TelegramChatSession;
}

export default mongoose.model("TelegramChatSession", schema);
