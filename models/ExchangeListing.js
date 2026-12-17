import mongoose from "mongoose";

// An offer to pass on near-expiry units. It holds no stock: units leave the lot when a transfer is approved.
const schema = new mongoose.Schema({
  bloodbank_id: { type: mongoose.Schema.Types.ObjectId, ref: "BloodBank", required: true, index: true },
  lot_id: { type: mongoose.Schema.Types.ObjectId, ref: "BloodInventory", required: true },
  blood_type: { type: String, required: true },
  units_listed: { type: Number, required: true, min: 1 },
  units_remaining: { type: Number, required: true, min: 0 },
  expiry_date: { type: Date, required: true },
  status: { type: String, enum: ["open", "closed", "withdrawn", "expired"], default: "open" }
}, { timestamps: true });

schema.index({ lot_id: 1 }, { unique: true, partialFilterExpression: { status: "open" } });
schema.index({ status: 1, expiry_date: 1 });

export default mongoose.models.ExchangeListing || mongoose.model("ExchangeListing", schema);
