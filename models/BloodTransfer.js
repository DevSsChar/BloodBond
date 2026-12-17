import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;

// Copied onto the transfer so that old forms never change when a profile is edited.
const party = {
  name: String,
  address: String,
  contact_number: String
};

const schema = new mongoose.Schema({
  listing_id: { type: ObjectId, ref: "ExchangeListing", required: true },
  lot_id: { type: ObjectId, ref: "BloodInventory", required: true },
  from_bank_id: { type: ObjectId, ref: "BloodBank", required: true, index: true },
  to_role: { type: String, enum: ["bloodbank_admin", "hospital"], required: true },
  to_user_id: { type: ObjectId, ref: "User", required: true, index: true },
  from_details: party,
  to_details: party,
  blood_type: { type: String, required: true },
  expiry_date: { type: Date, required: true },
  units_requested: { type: Number, required: true, min: 1 },
  units_approved: { type: Number, default: null },
  units_received: { type: Number, default: null },
  bag_numbers: { type: [String], default: [] },
  status: {
    type: String,
    enum: ["requested", "approved", "packed", "in_transit", "received", "declined", "cancelled", "refused"],
    default: "requested"
  },
  held: { type: Boolean, default: false },    // units are out of the sender's stock and owned by this transfer
  stocked: { type: Boolean, default: false }, // received units have been added to the receiver's stock
  resolution: { type: String, enum: ["returned", "discarded", null], default: null }, // after a refusal
  interstate: { type: Boolean, default: false },
  history: [{ _id: false, status: String, by: { type: ObjectId, ref: "User" }, at: { type: Date, default: Date.now }, note: String }]
}, { timestamps: true });

export default mongoose.models.BloodTransfer || mongoose.model("BloodTransfer", schema);
