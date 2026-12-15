import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import EmergencySlip from "@/models/EmergencySlip.js";
import { getFeatureFlags } from "@/lib/featureFlags.js";
import { loadVerification, MAX_OCR_ATTEMPTS } from "@/lib/emergencyVerification.js";
import { rateLimited } from "@/lib/abuseGuard.js";
import { extractSlip, SlipOcrError } from "@/lib/slipOcr.js";

const MAX_BYTES = 1024 * 1024;
const UNATTACHED_TTL_MS = 60 * 60 * 1000;

function sniffMime(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length > 12 && buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP") return "image/webp";
  return null;
}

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
    if (verification.ocr_attempts >= MAX_OCR_ATTEMPTS) {
      return NextResponse.json({ error: "Upload limit reached. Please start again." }, { status: 429 });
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

    // Count the attempt before calling the paid API.
    verification.ocr_attempts += 1;
    await verification.save();

    let extracted;
    try {
      extracted = await extractSlip({ buffer, mime });
    } catch (err) {
      if (err instanceof SlipOcrError) {
        const status = err.code === "not_configured" || err.code === "upstream" || err.code === "network" ? 502 : 422;
        return NextResponse.json({ error: err.message, code: err.code }, { status });
      }
      throw err;
    }

    // Replace any earlier unattached upload for this verification.
    await EmergencySlip.deleteMany({ verification_id: verification._id, request_id: null });
    const slip = await EmergencySlip.create({
      image: buffer,
      mime,
      verification_id: verification._id,
      ocr_raw: extracted,
      expires_at: new Date(Date.now() + UNATTACHED_TTL_MS)
    });

    return NextResponse.json({ slipId: slip._id.toString(), extracted });
  } catch (error) {
    console.error("slip upload error:", error);
    return NextResponse.json({ error: "Could not process the slip" }, { status: 500 });
  }
}
