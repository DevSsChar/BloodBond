import mongoose from "mongoose";

const bloodRequestSchema = new mongoose.Schema({
  requested_by_user: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  requested_by_hospital: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }, // hospital is also a user
  bloodbank_id: { type: mongoose.Schema.Types.ObjectId, ref: "BloodBank", required: true },
  blood_type: { type: String, required: true },
  component: { type: String, enum: ["whole_blood", "rdp", "sdp"], default: "whole_blood" },
  needed_by: { type: Date, default: null },
  doctor_order_confirmed: { type: Boolean, default: false },
  charge_inr: { type: Number, default: null, min: 0, max: 11000 },
  transport_note: { type: String, default: null },
  issued_at: { type: Date, default: null },
  units_required: { type: Number, required: true },
  request_type: { type: String, enum: ["normal", "emergency"], default: "emergency" },
  status: { type: String, enum: ["pending", "accepted", "rejected", "shortage_pending"], default: "pending" },
  requested_date: { type: Date, default: Date.now },
  fulfilled_date: { type: Date, default: null },
  rejection_reason: { type: String, default: null },
  shortage_reason: { type: String, default: null },
  inventory_checked_at: { type: Date, default: null },
  inventory_units_before: { type: Number, default: null },
  inventory_units_after: { type: Number, default: null },
  replacement_needed: { type: Boolean, default: false },
  replacement_assignment_status: {
    type: String,
    enum: ["not_required", "queued", "assigned", "completed", "no_show", "not_found"],
    default: "not_required"
  },
  replacement_donor_id: { type: mongoose.Schema.Types.ObjectId, ref: "Donor", default: null },
  replacement_contact_request_id: { type: mongoose.Schema.Types.ObjectId, ref: "DonorContactRequest", default: null },
  replacement_message: { type: String, default: null },
  replacement_completed_at: { type: Date, default: null },
  replacement_donation_id: { type: mongoose.Schema.Types.ObjectId, ref: "Donation", default: null },
  emergency_contact_name: { type: String, default: null },
  emergency_contact_mobile: { type: String, default: null },
  // Additional fields for emergency requests
  emergency_details: { type: String, default: null },
  hospital_location: { type: String, default: null },
  user_latitude: { type: Number, default: null },
  user_longitude: { type: Number, default: null },
  // Fields for non-logged-in emergency requests
  emergency_requester_name: { type: String, default: null },
  emergency_requester_email: { type: String, default: null },
  emergency_requester_phone: { type: String, default: null },
  relation_to_patient: { type: String, default: null },
  // Phone-verified + slip-backed emergency requests (purged 24h after the request is over)
  requester_verified_mobile: { type: String, default: null },
  verification_id: { type: mongoose.Schema.Types.ObjectId, ref: "PhoneVerification", default: null },
  slip_id: { type: mongoose.Schema.Types.ObjectId, ref: "EmergencySlip", default: null },
  slip_data: { type: Object, default: null },
  slip_flags: { type: [String], default: [] },
  bb_verification_status: { type: String, enum: ["unverified", "call_verified", "failed"], default: "unverified" },
  purge_after: { type: Date, default: null },
  pii_purged_at: { type: Date, default: null },
  // Intuitive request tracking (backward-compatible optional fields)
  tracking_step: { type: Number, min: 1, max: 5, default: null },
  tracking_updated_at: { type: Date, default: null },
  next_action_owner: { type: String, enum: ["family", "bank", "none"], default: null },
  next_action_text: { type: String, default: null },
  next_action_due_at: { type: Date, default: null },
  eta_at: { type: Date, default: null },
  preferred_language: { type: String, default: "en" },
  last_notified_signature: { type: String, default: null },
  last_notified_at: { type: Date, default: null },
  share_token_hash: { type: String, default: null },
  share_token_expires_at: { type: Date, default: null },
  share_token_revoked_at: { type: Date, default: null }
});

bloodRequestSchema.index({ purge_after: 1, pii_purged_at: 1 });
bloodRequestSchema.index({ share_token_hash: 1 }, { sparse: true });

// Re-register so a schema edit takes effect on hot reload (otherwise new fields are silently dropped).
if (mongoose.models.BloodRequest) delete mongoose.models.BloodRequest;

export default mongoose.model("BloodRequest", bloodRequestSchema);
    