import mongoose from "mongoose";
import { DISASTER_COMPONENTS } from "../lib/disaster.js";

const schema = new mongoose.Schema({
  event_id: { type: mongoose.Schema.Types.ObjectId, ref: "DisasterEvent", required: true, index: true },
  request_id: { type: mongoose.Schema.Types.ObjectId, ref: "DisasterRequest", required: true, index: true },
  from_bank_id: { type: mongoose.Schema.Types.ObjectId, ref: "BloodBank", required: true, index: true },
  from_bank_name: { type: String, required: true },
  to_hospital_name: { type: String, required: true },
  blood_type: { type: String, required: true },
  component: { type: String, enum: DISASTER_COMPONENTS, default: "rbc" },
  units: { type: Number, required: true, min: 1 },
  distance_km: { type: Number, default: 0 },
  bag_numbers: { type: [String], default: [] },
  status: {
    type: String,
    enum: ["suggested", "approved", "dispatched", "delivered", "cancelled"],
    default: "suggested",
    index: true
  },
  transfer_id: { type: mongoose.Schema.Types.ObjectId, ref: "BloodTransfer", default: null },
  suggested_at: { type: Date, default: Date.now },
  approved_at: { type: Date, default: null },
  approved_by: { type: String, default: null },
  dispatched_at: { type: Date, default: null },
  delivered_at: { type: Date, default: null }
}, { timestamps: true });

export default mongoose.models.DisasterAllocation || mongoose.model("DisasterAllocation", schema);
