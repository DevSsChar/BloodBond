import mongoose from "mongoose";

// Append-only, hash-chained record of consent changes and of banks or hospitals seeing or contacting donors.
// Holds ids and the actor's display name only: never contact details or health data.
const schema = new mongoose.Schema({
  seq: { type: Number, required: true, unique: true },
  prev_hash: { type: String, required: true },
  hash: { type: String, required: true },
  action: {
    type: String,
    enum: ["consent_granted", "consent_withdrawn", "donor_details_viewed", "donor_contacted"],
    required: true
  },
  actor_user_id: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  actor_role: { type: String, required: true },
  actor_name: { type: String, default: null },
  subject_donor_ids: { type: [mongoose.Schema.Types.ObjectId], default: [], index: true },
  purpose: { type: String, default: null },
  notice_version: { type: String, default: null },
  meta: { type: mongoose.Schema.Types.Mixed, default: undefined },
  created_at: { type: Date, required: true }
}, { versionKey: false });

const blocked = (what) => () => {
  throw new Error(`AuditLog is append-only: ${what} is not allowed`);
};

for (const op of [
  "updateOne", "updateMany", "findOneAndUpdate", "findOneAndReplace", "replaceOne",
  "deleteOne", "deleteMany", "findOneAndDelete"
]) {
  schema.pre(op, blocked(op));
}
// document-level: saving an existing entry, or removing/updating one
schema.pre("save", function () {
  if (!this.isNew) throw new Error("AuditLog is append-only: saving an existing entry is not allowed");
});
schema.pre("deleteOne", { document: true, query: false }, blocked("deleteOne"));
schema.pre("updateOne", { document: true, query: false }, blocked("updateOne"));

export default mongoose.models.AuditLog || mongoose.model("AuditLog", schema);
