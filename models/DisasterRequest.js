import mongoose from "mongoose";
import { DISASTER_COMPONENTS, URGENCY_LEVELS } from "../lib/disaster.js";

const itemSchema = new mongoose.Schema({
  blood_type: { type: String, required: true },
  component: { type: String, enum: DISASTER_COMPONENTS, default: "rbc" },
  units_requested: { type: Number, required: true, min: 1 },
  units_allocated: { type: Number, default: 0, min: 0 },
  units_delivered: { type: Number, default: 0, min: 0 }
}, { _id: false });

const schema = new mongoose.Schema({
  event_id: { type: mongoose.Schema.Types.ObjectId, ref: "DisasterEvent", required: true, index: true },
  hospital_id: { type: mongoose.Schema.Types.ObjectId, ref: "HospitalProfile", default: null },
  hospital_name: { type: String, required: true, trim: true },
  location: {
    lat: { type: Number, required: true },
    lng: { type: Number, required: true }
  },
  urgency: { type: String, enum: URGENCY_LEVELS, default: "within_1h" },
  patient_count: { type: Number, default: 1, min: 1 },
  items: { type: [itemSchema], required: true, validate: (v) => Array.isArray(v) && v.length > 0 },
  priority_score: { type: Number, required: true, index: true },
  status: {
    type: String,
    enum: ["open", "partially_allocated", "allocated", "fulfilled", "cancelled"],
    default: "open"
  },
  // Idempotency key so offline PWA retries never create duplicate batch requests
  client_request_id: { type: String, default: undefined },
  created_by: { type: String, default: null }
}, { timestamps: true });

schema.index({ client_request_id: 1 }, { unique: true, sparse: true });

export default mongoose.models.DisasterRequest || mongoose.model("DisasterRequest", schema);
