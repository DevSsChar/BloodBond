import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import EmergencySlip from "@/models/EmergencySlip.js";
import { getFeatureFlags } from "@/lib/featureFlags.js";
import { loadVerification } from "@/lib/emergencyVerification.js";
import { rateLimited } from "@/lib/abuseGuard.js";
import { classifySlip } from "@/lib/slipClassify.js";
import { gateClassification } from "@/lib/slipSchema.js";

const MAX_BYTES = 1024 * 1024;
const UNATTACHED_TTL_MS = 60 * 60 * 1000;

function sniffMime(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length > 12 && buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP") return "image/webp";
  return null;
}

// The slip photo is stored for the blood bank. A model only classifies it (no text is read); see gateClassification.
export async function POST(req) {
  try {
    if (!getFeatureFlags().emergencyVerificationEnabled) {
      return NextResponse.json({ error: "Verification is not enabled" }, { status: 404 });
    }
    if (await rateLimited(req, "slip", 6, 10 * 60 * 1000)) {
      return NextResponse.json({ error: "Too many requests. Please try again later." }, { status: 429 });
    }

    const form = await req.formData();
    const file = form.get("slip");
    await connectDB();

    const verification = await loadVerification(form.get("verificationId"), form.get("secret"));
    if (!verification || verification.status !== "verified") {
      return NextResponse.json({ error: "Verify your phone number first" }, { status: 403 });
    }
    if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function") {
      return NextResponse.json({ error: "Upload a photo of the doctor's slip" }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: "Image is too large (max 1 MB)" }, { status: 413 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const mime = sniffMime(buffer);
    if (!mime) {
      return NextResponse.json({ error: "Only JPEG, PNG or WebP images are accepted" }, { status: 415 });
    }

    // Input gate is above (type, size, rate limit). Output gate: only enums/booleans come back.
    let gate;
    try {
      gate = gateClassification(await classifySlip({ buffer, mime }));
    } catch (err) {
      console.warn("slip classification skipped:", err.message);
      gate = { accept: true, flags: ["unchecked"] }; // fail open: never block an emergency on our own outage
    }
    if (!gate.accept) {
      return NextResponse.json({ error: gate.message }, { status: 422 });
    }

    // Replace any earlier unattached upload for this verification.
    await EmergencySlip.deleteMany({ verification_id: verification._id, request_id: null });
    const slip = await EmergencySlip.create({
      image: buffer,
      mime,
      flags: gate.flags,
      verification_id: verification._id,
      expires_at: new Date(Date.now() + UNATTACHED_TTL_MS)
    });

    return NextResponse.json({ slipId: slip._id.toString() });
  } catch (error) {
    console.error("slip upload error:", error);
    return NextResponse.json({ error: "Could not save the slip" }, { status: 500 });
  }
}
