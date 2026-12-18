const { DonationRecord } = require("../models/DonationRecord");
const { User } = require("../models/User");
const { createUserNotifications, notifyAfterAction } = require("../services/notification-service");
const AppError = require("../utils/app-error");

function dateOnly(value) {
  const date = new Date(value);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function serializeDonorRecord(record) {
  return {
    id: record._id,
    organization: record.organization,
    donationDate: record.donationDate,
    referenceCode: record.referenceCode || null,
    status: record.status,
    isDemo: Boolean(record.isDemo),
    rejectionReason: record.rejectionReason || null,
    verifiedAt: record.status === "verified" ? record.reviewedAt : null,
    certificateNumber: record.status === "verified"
      ? `JP-DON-${record._id.toString().toUpperCase()}`
      : null,
    createdAt: record.createdAt,
  };
}

async function notifyOrganizationOfSubmission(record, donorId) {
  return notifyAfterAction(() => createUserNotifications({
    recipientIds: [record.organization],
    actorId: donorId,
    type: "donation_submitted",
    title: "Donation record submitted",
    message: "A donor submitted a donation record for your organization to review.",
    resourceType: "donation_record",
    resourceId: record._id,
    eventKey: `donation:${record._id}:submitted:${record.updatedAt.getTime()}`,
  }));
}

async function listVerifiedOrganizations(request, response) {
  const filter = {
    role: { $in: ["hospital", "blood_bank"] },
    verificationStatus: "verified",
    isActive: true,
  };
  const searchTerm = typeof request.query.q === "string" ? request.query.q.trim() : "";
  if (searchTerm) {
    const prefix = { $regex: `^${escapeRegex(searchTerm)}`, $options: "i" };
    filter.$or = [
      { organizationName: prefix },
      { city: prefix },
    ];
  }

  const organizations = await User.find(filter)
    .select("organizationName role city isDemo")
    .sort({ organizationName: 1 })
    .limit(20)
    .lean();

  return response.json({
    items: organizations.map((organization) => ({
      id: organization._id,
      name: organization.organizationName,
      role: organization.role,
      city: organization.city || null,
      isDemo: Boolean(organization.isDemo),
    })),
  });
}

async function listMyDonationRecords(request, response) {
  const records = await DonationRecord.find({ donor: request.user._id, isDemo: { $ne: true } })
    .populate("organization", "organizationName role city")
    .sort({ donationDate: -1, createdAt: -1 })
    .limit(100)
    .lean();

  return response.json({
    items: records.map((record) => ({
      ...serializeDonorRecord(record),
      organization: record.organization ? {
        id: record.organization._id,
        name: record.organization.organizationName,
        role: record.organization.role,
        city: record.organization.city || null,
      } : null,
    })),
  });
}

async function createDonationRecord(request, response) {
  const donationDate = dateOnly(request.body.donationDate);
  const today = dateOnly(new Date());
  if (Number.isNaN(donationDate.getTime()) || donationDate > today) {
    throw new AppError(400, "Donation date must be today or earlier");
  }

  const organization = await User.findOne({
    _id: request.body.organizationId,
    role: { $in: ["hospital", "blood_bank"] },
    verificationStatus: "verified",
    isActive: true,
  }).select("_id");
  if (!organization) {
    throw new AppError(404, "Verified organization not found");
  }

  const existing = await DonationRecord.findOne({
    donor: request.user._id,
    organization: organization._id,
    donationDate,
  });
  if (existing && existing.status !== "rejected") {
    throw new AppError(409, "A donation record already exists for this organization and date");
  }

  if (existing) {
    existing.status = "pending";
    existing.referenceCode = request.body.referenceCode?.trim();
    existing.rejectionReason = undefined;
    existing.reviewedAt = undefined;
    existing.reviewedBy = undefined;
    await existing.save();
    const notificationWarning = await notifyOrganizationOfSubmission(existing, request.user._id);
    return response.json({
      record: serializeDonorRecord(existing),
      ...(notificationWarning ? { notificationWarning } : {}),
    });
  }

  try {
    const record = await DonationRecord.create({
      donor: request.user._id,
      organization: organization._id,
      donationDate,
      referenceCode: request.body.referenceCode?.trim(),
      status: "pending",
    });
    const notificationWarning = await notifyOrganizationOfSubmission(record, request.user._id);
    return response.status(201).json({
      record: serializeDonorRecord(record),
      ...(notificationWarning ? { notificationWarning } : {}),
    });
  } catch (error) {
    if (error.code === 11000) {
      throw new AppError(409, "A donation record already exists for this organization and date");
    }
    throw error;
  }
}

async function listOrganizationDonationRecords(request, response) {
  const records = await DonationRecord.find({
    organization: request.user._id,
    status: "pending",
    isDemo: { $ne: true },
  })
    .populate("donor", "fullName")
    .sort({ donationDate: -1, createdAt: 1 })
    .limit(100)
    .lean();

  return response.json({
    items: records.map((record) => ({
      id: record._id,
      donorName: record.donor?.fullName || null,
      donationDate: record.donationDate,
      referenceCode: record.referenceCode || null,
      createdAt: record.createdAt,
    })),
  });
}

async function updateDonationVerification(request, response) {
  const { status, rejectionReason } = request.body;
  const now = new Date();
  const update = {
    $set: {
      status,
      reviewedAt: now,
      reviewedBy: request.user._id,
      ...(status === "rejected" ? { rejectionReason: rejectionReason.trim() } : {}),
    },
  };
  if (status === "verified") {
    update.$unset = { rejectionReason: 1 };
  }

  const record = await DonationRecord.findOneAndUpdate(
    { _id: request.params.id, organization: request.user._id, status: "pending" },
    update,
    { new: true, runValidators: true },
  );
  if (!record) {
    const exists = await DonationRecord.exists({
      _id: request.params.id,
      organization: request.user._id,
    });
    if (!exists) {
      throw new AppError(404, "Donation record not found");
    }
    throw new AppError(409, "This donation record has already been reviewed");
  }

  const notificationWarning = await notifyAfterAction(() => createUserNotifications({
    recipientIds: [record.donor],
    actorId: request.user._id,
    type: status === "verified" ? "donation_verified" : "donation_rejected",
    title: status === "verified" ? "Donation record verified" : "Donation record needs attention",
    message: status === "verified"
      ? "A verified organization has confirmed your donation record."
      : "A verified organization could not confirm your donation record. Review its note and update your submission.",
    resourceType: "donation_record",
    resourceId: record._id,
    eventKey: `donation:${record._id}:${status}`,
  }));

  return response.json({
    record: {
      id: record._id,
      status: record.status,
      verifiedAt: record.status === "verified" ? record.reviewedAt : null,
      rejectionReason: record.rejectionReason || null,
    },
    ...(notificationWarning ? { notificationWarning } : {}),
  });
}

async function getDonationCertificate(request, response) {
  const record = await DonationRecord.findOne({
    _id: request.params.id,
    donor: request.user._id,
    status: "verified",
  })
    .populate("donor", "fullName")
    .populate("organization", "organizationName")
    .populate("reviewedBy", "fullName")
    .lean();
  if (!record) {
    throw new AppError(404, "Verified donation certificate not found");
  }

  return response.json({
    certificate: {
      certificateNumber: `JP-DON-${record._id.toString().toUpperCase()}`,
      isDemo: Boolean(record.isDemo),
      donorName: record.donor.fullName,
      organizationName: record.organization?.organizationName || "Verified organization",
      donationDate: record.donationDate,
      verifiedAt: record.reviewedAt,
      verifiedBy: record.reviewedBy?.fullName || null,
    },
  });
}

module.exports = {
  createDonationRecord,
  getDonationCertificate,
  listMyDonationRecords,
  listOrganizationDonationRecords,
  listVerifiedOrganizations,
  updateDonationVerification,
};
