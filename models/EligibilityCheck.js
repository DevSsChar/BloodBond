import mongoose from "mongoose";

// The last eligibility check a registered donor chose to save. Holds only the result, a category and a date.
// The answers themselves are never stored.
const schema = new mongoose.Schema({
  donor_id: { type: mongoose.Schema.Types.ObjectId, ref: "Donor", required: true, unique: true },
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  result: { type: String, enum: ["eligible", "deferred", "permanent"], required: true },
  category: { type: String, default: null },
  eligible_from: { type: Date, default: null },
  checked_at: { type: Date, required: true },
  reminder_sent_at: { type: Date, default: null }
}, { timestamps: true });

schema.index({ result: 1, eligible_from: 1, reminder_sent_at: 1 });

export default mongoose.models.EligibilityCheck || mongoose.model("EligibilityCheck", schema);
