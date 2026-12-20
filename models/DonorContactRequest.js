import mongoose from 'mongoose';

const donorContactRequestSchema = new mongoose.Schema({
  requesterId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  donorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Donor', // Changed from 'Doner' to 'Donor'
    required: true
  },
  bloodType: {
    type: String,
    required: true
  },
  component: {
    type: String,
    enum: ['whole_blood', 'sdp'],
    default: 'whole_blood'
  },
  hospitalRequestId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'HospitalRequest',
    default: null
  },
  wave: {
    type: Number,
    default: 1
  },
  standby_until: {
    type: Date,
    default: null
  },
  urgencyLevel: {
    type: String,
    enum: ['Low', 'Medium', 'High', 'Critical'],
    default: 'Medium'
  },
  message: {
    type: String,
    maxlength: 500
  },
  status: {
    type: String,
    enum: ['pending', 'accepted', 'standby', 'rejected', 'expired', 'completed', 'no_show'],
    default: 'pending'
  },
  requestDate: {
    type: Date,
    default: Date.now
  },
  responseDate: {
    type: Date
  },
  completedAt: {
    type: Date,
    default: null
  },
  completedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  noShowAt: {
    type: Date,
    default: null
  },
  expiresAt: {
    type: Date,
    default: () => new Date(Date.now() + 24 * 60 * 60 * 1000) // 24 hours from now for pending requests
  }
}, {
  timestamps: true
});

// Index for efficient queries
donorContactRequestSchema.index({ donorId: 1, status: 1 });
donorContactRequestSchema.index({ requesterId: 1, status: 1 });
donorContactRequestSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const DonorContactRequest = mongoose.models.DonorContactRequest || 
  mongoose.model('DonorContactRequest', donorContactRequestSchema);

export default DonorContactRequest;