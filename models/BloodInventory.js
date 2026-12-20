import mongoose from "mongoose";

const bloodInventorySchema = new mongoose.Schema({
  bloodbank_id: { type: mongoose.Schema.Types.ObjectId, ref: "BloodBank", required: true },
  blood_type: { type: String, required: true },
  component: { type: String, enum: ["whole_blood", "rbc", "ffp", "rdp", "sdp"], default: "whole_blood" },
  storage_note: { type: String, default: null },
  units_available: { type: Number, required: true },
  date_of_entry: { type: Date, default: Date.now },
  expiry_date: { type: Date, required: true },
  source: { type: String, enum: ["own", "transfer"], default: "own" },
  transfer_id: { type: mongoose.Schema.Types.ObjectId, ref: "BloodTransfer" },
  expiry_alerted_at: { type: Date, default: null } // set once the bank has been told
});

// One transfer can create only one lot, even if "Received" is sent twice.
bloodInventorySchema.index({ transfer_id: 1 }, { unique: true, partialFilterExpression: { transfer_id: { $type: "objectId" } } });

export default mongoose.models.BloodInventory || mongoose.model("BloodInventory", bloodInventorySchema);
