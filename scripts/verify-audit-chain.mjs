// Read-only check of the audit log's hash chain. Prints OK or the first broken entry.
// Usage (set MONGODB_URI to the database you want to check, then):  npm run verify:audit
import mongoose from "mongoose";
import { verifyChain } from "../lib/auditChain.js";

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error("Set MONGODB_URI to the database to check.");
  process.exit(2);
}

try {
  await mongoose.connect(uri, { connectTimeoutMS: 30000 });
  const entries = await mongoose.connection.db
    .collection("auditlogs")
    .find({}, { projection: { _id: 0 } })
    .sort({ seq: 1 })
    .toArray();
  const result = verifyChain(entries);
  if (result.ok) {
    const last = entries[entries.length - 1];
    console.log(`OK: ${result.count} entries, chain intact.`);
    if (last) console.log(`Latest: #${last.seq} ${last.hash}`);
    process.exitCode = 0;
  } else {
    console.error(`BROKEN at entry #${result.at}: ${result.reason}`);
    process.exitCode = 1;
  }
} catch (err) {
  console.error("Could not check the log:", err.message);
  process.exitCode = 2;
} finally {
  await mongoose.disconnect().catch(() => {});
}
