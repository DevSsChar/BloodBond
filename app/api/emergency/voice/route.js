import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import { getFeatureFlags } from "@/lib/featureFlags.js";
import { loadVerification, MAX_VOICE_ATTEMPTS } from "@/lib/emergencyVerification.js";
import { rateLimited } from "@/lib/abuseGuard.js";
import { parseDetails, transcribe, VoiceError } from "@/lib/voiceParse.js";

const MAX_BYTES = 2 * 1024 * 1024; // 60 s of audio (Safari AAC is the largest)

function sniffAudio(b) {
  if (b.length > 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "audio/webm";
  if (b.length > 4 && b.subarray(0, 4).toString() === "OggS") return "audio/ogg";
  if (b.length > 12 && b.subarray(4, 8).toString() === "ftyp") return "audio/mp4";
  if (b.length > 12 && b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WAVE") return "audio/wav";
  return null;
}

// Audio and transcript are processed in memory and never stored.
export async function POST(req) {
  try {
    if (!getFeatureFlags().emergencyVerificationEnabled) {
      return NextResponse.json({ error: "Verification is not enabled" }, { status: 404 });
    }
    if (await rateLimited(req, "voice", 6, 10 * 60 * 1000)) {
      return NextResponse.json({ error: "Too many requests. Please try again later." }, { status: 429 });
    }

    const form = await req.formData();
    const file = form.get("audio");
    await connectDB();

    const verification = await loadVerification(form.get("verificationId"), form.get("secret"));
    if (!verification || verification.status !== "verified") {
      return NextResponse.json({ error: "Verify your phone number first" }, { status: 403 });
    }
    if (verification.voice_attempts >= MAX_VOICE_ATTEMPTS) {
      return NextResponse.json({ error: "Voice limit reached. Please type the details." }, { status: 429 });
    }
    if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function") {
      return NextResponse.json({ error: "No recording received" }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: "Recording is too long (max about 60 seconds)" }, { status: 413 });
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    const mime = sniffAudio(buffer);
    if (!mime) return NextResponse.json({ error: "Unsupported audio format" }, { status: 415 });

    // Count the attempt before calling the paid API.
    verification.voice_attempts += 1;
    await verification.save();

    try {
      const transcript = await transcribe({ buffer, mime });
      const extracted = await parseDetails(transcript);
      return NextResponse.json({ transcript, extracted });
    } catch (err) {
      if (err instanceof VoiceError) {
        const status = ["not_configured", "upstream", "network"].includes(err.code) ? 502 : 422;
        return NextResponse.json({ error: err.message, code: err.code }, { status });
      }
      throw err;
    }
  } catch (error) {
    console.error("voice route error:", error);
    return NextResponse.json({ error: "Could not process the recording" }, { status: 500 });
  }
}
