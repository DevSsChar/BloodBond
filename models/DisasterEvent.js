import mongoose from "mongoose";

const schema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  type: { type: String, enum: ["accident", "flood", "outbreak", "other"], default: "accident" },
  status: { type: String, enum: ["active", "closed"], default: "active", index: true },
  center: {
    lat: { type: Number, required: true },
    lng: { type: Number, required: true }
  },
  radius_km: { type: Number, default: 50, min: 1, max: 300 },
  estimated_injured: { type: Number, default: 0, min: 0 },
  triggered_by: { type: String, required: true },
  triggered_at: { type: Date, default: Date.now },
  closed_by: { type: String, default: null },
  closed_at: { type: Date, default: null },
  close_out_report: { type: mongoose.Schema.Types.Mixed, default: null }
}, { timestamps: true });

export default mongoose.models.DisasterEvent || mongoose.model("DisasterEvent", schema);
