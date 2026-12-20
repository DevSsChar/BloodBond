import mongoose from "mongoose";

const donorSchema = new mongoose.Schema({
  donor_id: { type: mongoose.Schema.Types.ObjectId, auto: true }, // primary key
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }, // FK → User
  date_of_birth: { type: Date },
  age: { type: Number, required: true }, // Donor's age
  gender: { type: String, enum: ["male", "female", "other", null], default: null },
  blood_type: { type: String, required: true },
  mobile_number: { type: String, required: true }, // Donor's mobile number
  weight: { type: Number, required: true },
  emergency_contact_mobile: { type: String, required: true },
  total_donations: { type: Number, default: 0 }, // donation count
  last_donation_date: { type: Date, default: null },
  next_eligible_at: { type: Date, default: null },
  
  // Critical Service Fields
  is_critical_ready: { type: Boolean, default: false }, // Ready for emergency requests
  // Platelet apheresis readiness (tagged after screening visit)
  apheresis_ready: { type: Boolean, default: false },
  apheresis_screened_at: { type: Date, default: null },
  last_apheresis_at: { type: Date, default: null },
  // Set by the eligibility checker when the donor says they can never donate. Hides them from banks and alerts.
  permanently_deferred: { type: Boolean, default: false },
  current_location: {
    type: { type: String, enum: ['Point'], default: 'Point' },
    coordinates: { type: [Number], default: [0, 0] } // [longitude, latitude]
  },
  
  // Request Response Tracking
  accepted_requests: { type: Number, default: 0 }, // Count of accepted blood requests
  recent_activity: [{
    type: { type: String }, // 'request_accepted', 'donation_completed', etc.
    description: { type: String },
    date: { type: Date, default: Date.now },
    details: { type: mongoose.Schema.Types.Mixed } // Additional data
  }],
  
  created_at: { type: Date, default: Date.now }
});

// Add geospatial index for location-based queries
donorSchema.index({ current_location: '2dsphere' });

export default mongoose.models.Donor || mongoose.model("Donor", donorSchema);
