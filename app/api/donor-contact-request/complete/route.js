import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth-config.js";
import connectDB from "@/db/connectDB.mjs";
import DonorContactRequest from "@/models/DonorContactRequest.js";
import BloodRequest from "@/models/BloodRequest.js";
import BloodBank from "@/models/BloodBank.js";
import User from "@/models/user.js";
import { recordCompletedDonation } from "@/lib/donations.js";

export async function PATCH(req) {
  try {
    await connectDB();

    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await User.findOne({ email: session.user.email });
    if (!user || user.role !== "bloodbank_admin") {
      return NextResponse.json(
        { error: "Access denied. Blood bank admin role required." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const {
      requestId,
      outcome = "completed",
      unitsDonated = 1,
      donatedAt = null,
      addToInventory = false,
      expiryDate = null
    } = body;

    if (!requestId || !["completed", "no_show"].includes(outcome)) {
      return NextResponse.json(
        { error: "requestId and valid outcome ('completed' or 'no_show') are required" },
        { status: 400 }
      );
    }

    const contactRequest = await DonorContactRequest.findById(requestId);
    if (!contactRequest) {
      return NextResponse.json({ error: "Donor contact request not found" }, { status: 404 });
    }

    const bloodBank = await BloodBank.findOne({ user_id: user._id });
    const linkedBloodRequest = await BloodRequest.findOne({
      replacement_contact_request_id: contactRequest._id
    });

    const isDirectOwner = String(contactRequest.requesterId) === String(user._id);
    const isLinkedBankOwner =
      linkedBloodRequest &&
      bloodBank &&
      String(linkedBloodRequest.bloodbank_id) === String(bloodBank._id);

    if (!isDirectOwner && !isLinkedBankOwner) {
      return NextResponse.json(
        { error: "Not authorized to complete this donor request" },
        { status: 403 }
      );
    }

    if (contactRequest.status === "completed") {
      return NextResponse.json({
        success: true,
        alreadyCompleted: true,
        message: "Donation already recorded for this request",
        request: contactRequest
      });
    }

    if (!["accepted", "pending"].includes(contactRequest.status)) {
      return NextResponse.json(
        { error: `Cannot mark ${outcome} from status '${contactRequest.status}'` },
        { status: 400 }
      );
    }

    const now = new Date();

    if (outcome === "no_show") {
      contactRequest.status = "no_show";
      contactRequest.noShowAt = now;
      contactRequest.expiresAt = null;
      await contactRequest.save();

      if (linkedBloodRequest) {
        linkedBloodRequest.replacement_assignment_status = "no_show";
        await linkedBloodRequest.save();
      }

      return NextResponse.json({
        success: true,
        message: "Marked as no show",
        request: contactRequest
      });
    }

    const source = linkedBloodRequest ? "replacement_request" : "contact_request";
    const result = await recordCompletedDonation({
      donorProfileId: contactRequest.donorId,
      bloodbankId: bloodBank?._id || null,
      bloodbankUserId: user._id,
      bloodType: contactRequest.bloodType,
      unitsDonated,
      donatedAt: donatedAt || now,
      recordedByUserId: user._id,
      source,
      sourceId: contactRequest._id,
      addToInventory: Boolean(addToInventory),
      inventoryExpiryDate: expiryDate
    });

    contactRequest.status = "completed";
    contactRequest.completedAt = result.donation.donated_at || now;
    contactRequest.completedBy = user._id;
    contactRequest.expiresAt = null;
    await contactRequest.save();

    if (linkedBloodRequest) {
      linkedBloodRequest.replacement_assignment_status = "completed";
      linkedBloodRequest.replacement_completed_at = result.donation.donated_at || now;
      linkedBloodRequest.replacement_donation_id = result.donation._id;
      await linkedBloodRequest.save();
    }

    return NextResponse.json({
      success: true,
      message: result.alreadyRecorded
        ? "Donation already recorded"
        : "Donation recorded and thank-you email scheduled",
      request: contactRequest,
      donation: result.donation,
      scheduledEmailsCount: result.scheduledEmailsCount,
      nextEligibleAt: result.nextEligibleAt
    });
  } catch (error) {
    console.error("Error completing donor contact request:", error);
    return NextResponse.json(
      { error: error.message || "Failed to complete donor contact request" },
      { status: error.statusCode || 500 }
    );
  }
}
