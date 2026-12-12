import mongoose from "mongoose";

const scheduledEmailSchema = new mongoose.Schema({
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  donor_id: { type: mongoose.Schema.Types.ObjectId, ref: "Donor", default: null },
  donation_id: { type: mongoose.Schema.Types.ObjectId, ref: "Donation", required: true },
  to_email: { type: String, required: true },
  kind: {
    type: String,
    enum: ["donation_thank_you", "eligibility_reminder"],
    required: true
  },
  subject: { type: String, required: true },
  text: { type: String, required: true },
  html: { type: String, required: true },
  scheduled_for: { type: Date, required: true },
  status: {
    type: String,
    enum: ["pending", "processing", "sent", "failed", "cancelled"],
    default: "pending"
  },
  attempts: { type: Number, default: 0 },
  last_error: { type: String, default: null },
  sent_at: { type: Date, default: null },
  message_id: { type: String, default: null }
}, { timestamps: true });

scheduledEmailSchema.index({ donation_id: 1, kind: 1 }, { unique: true });
scheduledEmailSchema.index({ status: 1, scheduled_for: 1 });

export default mongoose.models.ScheduledEmail || mongoose.model("ScheduledEmail", scheduledEmailSchema);
