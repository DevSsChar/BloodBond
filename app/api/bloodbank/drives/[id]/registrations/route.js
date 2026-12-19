import { NextResponse } from "next/server";
import connectDB from "@/db/connectDB.mjs";
import DonationDrive from "@/models/DonationDrive.js";
import DriveRegistration from "@/models/DriveRegistration.js";
import Donor from "@/models/Doner.js";
import { authenticateRole } from "@/lib/roleAuth.js";
import { recordCompletedDonation } from "@/lib/donations.js";
import { auditDonorAccess } from "@/lib/audit.js";

async function enrichRegistrationsWithDonorProfiles(registrations) {
  const userIds = registrations
    .map((r) => r.donor_id?._id || r.donor_id)
    .filter(Boolean);
  if (!userIds.length) return registrations;

  const profiles = await Donor.find({ user_id: { $in: userIds } })
    .select("user_id mobile_number blood_type gender")
    .lean();
  const profileByUser = new Map(profiles.map((p) => [String(p.user_id), p]));

  return registrations.map((reg) => {
    const obj = typeof reg.toObject === "function" ? reg.toObject() : { ...reg };
    const uid = String(obj.donor_id?._id || obj.donor_id || "");
    const profile = profileByUser.get(uid);
    if (obj.donor_id && typeof obj.donor_id === "object" && profile) {
      obj.donor_id = {
        ...obj.donor_id,
        phone: obj.donor_id.phone || profile.mobile_number || null,
        mobile_number: profile.mobile_number || null,
        blood_type: obj.donor_id.blood_type || profile.blood_type || null,
        gender: profile.gender || null
      };
    }
    return obj;
  });
}

// Get registrations for a specific drive
export async function GET(req, { params }) {
  const auth = await authenticateRole(req, ['bloodbank_admin']);
  if (!auth.success) {
    return NextResponse.json(
      { error: auth.error },
      { status: auth.status }
    );
  }

  await connectDB();

  try {
    const { id } = await params;

    // Verify the drive belongs to this bloodbank
    const drive = await DonationDrive.findOne({
      _id: id,
      organizer_id: auth.userId,
      organizer_type: 'bloodbank_admin'
    });

    if (!drive) {
      return NextResponse.json(
        { error: "Drive not found or access denied" },
        { status: 404 }
      );
    }

    // Get all registrations for this drive
    const rawRegistrations = await DriveRegistration.find({
      drive_id: id
    })
    .populate('donor_id', 'name email')
    .sort({ registration_date: -1 });

    const registrations = await enrichRegistrationsWithDonorProfiles(rawRegistrations);

    // The list shows each registrant's phone number. Record it, and show nothing if it cannot be recorded.
    try {
      const userIds = rawRegistrations.map((r) => r.donor_id?._id || r.donor_id).filter(Boolean);
      const donorProfiles = userIds.length
        ? await Donor.find({ user_id: { $in: userIds } }).select("_id").lean()
        : [];
      await auditDonorAccess({
        action: "donor_details_viewed",
        user: auth.user,
        donorIds: donorProfiles.map((d) => d._id),
        meta: { where: "drive_registrations" }
      });
    } catch (auditError) {
      console.error("Audit write failed for drive registrations:", auditError.message);
      return NextResponse.json(
        { error: "Could not record access to donor details. Please try again." },
        { status: 503 }
      );
    }

    // Group registrations by status
    const stats = {
      total: registrations.length,
      registered: registrations.filter(r => r.status === 'registered').length,
      attended: registrations.filter(r => r.status === 'attended').length,
      cancelled: registrations.filter(r => r.status === 'cancelled').length
    };

    return NextResponse.json({
      success: true,
      drive,
      registrations,
      stats
    });

  } catch (error) {
    console.error("Error fetching drive registrations:", error);
    return NextResponse.json(
      { error: "Failed to fetch registrations" },
      { status: 500 }
    );
  }
}

// Update registration status (for attendance tracking)
export async function PATCH(req, { params }) {
  const auth = await authenticateRole(req, ['bloodbank_admin']);
  if (!auth.success) {
    return NextResponse.json(
      { error: auth.error },
      { status: auth.status }
    );
  }

  await connectDB();

  try {
    const { id } = await params;
    const body = await req.json();
    const { registration_id, status, units_donated = 1 } = body;

    // Validate status
    const validStatuses = ['registered', 'attended', 'cancelled'];
    if (!validStatuses.includes(status)) {
      return NextResponse.json(
        { error: "Invalid status. Must be one of: " + validStatuses.join(', ') },
        { status: 400 }
      );
    }

    // Verify the drive belongs to this bloodbank
    const drive = await DonationDrive.findOne({
      _id: id,
      organizer_id: auth.userId,
      organizer_type: 'bloodbank_admin'
    });

    if (!drive) {
      return NextResponse.json(
        { error: "Drive not found or access denied" },
        { status: 404 }
      );
    }

    const existingRegistration = await DriveRegistration.findOne({
      _id: registration_id,
      drive_id: id
    });

    if (!existingRegistration) {
      return NextResponse.json(
        { error: "Registration not found" },
        { status: 404 }
      );
    }

    const now = new Date();
    const transitioningToAttended =
      status === 'attended' && existingRegistration.status !== 'attended';

    // Record the donation FIRST: if the donor is in their recovery period this throws (409)
    // and the registration must not be left marked as attended.
    let donationResult = null;
    if (transitioningToAttended) {
      donationResult = await recordCompletedDonation({
        donorUserId: existingRegistration.donor_id?._id || existingRegistration.donor_id,
        bloodbankUserId: auth.userId,
        unitsDonated: units_donated,
        donatedAt: existingRegistration.attendance_date || now,
        recordedByUserId: auth.userId,
        source: "drive",
        sourceId: existingRegistration._id
      });
    }

    existingRegistration.status = status;
    if (status === 'attended' && !existingRegistration.attendance_date) {
      existingRegistration.attendance_date = now;
    }
    await existingRegistration.save();

    await existingRegistration.populate('donor_id', 'name email');
    const [enriched] = await enrichRegistrationsWithDonorProfiles([existingRegistration]);

    return NextResponse.json({
      success: true,
      message: transitioningToAttended
        ? "Donor marked attended, donation recorded, and thank-you email scheduled"
        : "Registration status updated successfully",
      registration: enriched,
      donation: donationResult?.donation || null,
      scheduledEmailsCount: donationResult?.scheduledEmailsCount || 0,
      nextEligibleAt: donationResult?.nextEligibleAt || null
    });

  } catch (error) {
    console.error("Error updating registration status:", error);
    return NextResponse.json(
      {
        error: error.statusCode ? error.message : "Failed to update registration status",
        ...(error.code === "DONOR_IN_COOLDOWN" && { code: error.code, nextEligibleAt: error.nextEligibleAt })
      },
      { status: error.statusCode || 500 }
    );
  }
}
