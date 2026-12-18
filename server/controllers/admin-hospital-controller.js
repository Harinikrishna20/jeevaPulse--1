const { Hospital } = require("../models/Hospital");
const { HospitalStaff, permissions } = require("../models/HospitalStaff");
const { User } = require("../models/User");
const { recordAdminAuditEvent } = require("../services/admin-audit-service");
const { createUserNotifications, notifyAfterAction } = require("../services/notification-service");
const AppError = require("../utils/app-error");

function serializeAdminHospital(hospital) {
  return {
    id: hospital._id,
    hospitalName: hospital.hospitalName,
    officialEmail: hospital.officialEmail || null,
    registrationNumber: hospital.registrationNumber || null,
    address: hospital.address || null,
    city: hospital.city,
    state: hospital.state || null,
    contactNumber: hospital.contactNumber || null,
    bloodBankAvailable: Boolean(hospital.bloodBankAvailable),
    verificationStatus: hospital.verificationStatus,
    verificationNotes: hospital.verificationNotes || null,
    isActive: hospital.isActive,
    isDemo: Boolean(hospital.isDemo),
    createdAt: hospital.createdAt,
  };
}

async function listAdminHospitals(request, response) {
  const page = Number(request.query.page) || 1;
  const limit = Number(request.query.limit) || 20;
  const filter = {};
  if (request.query.status) {
    filter.verificationStatus = request.query.status;
  }
  if (request.query.q) {
    const escaped = request.query.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [
      { hospitalName: { $regex: escaped, $options: "i" } },
      { city: { $regex: escaped, $options: "i" } },
    ];
  }
  const [hospitals, totalItems] = await Promise.all([
    Hospital.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Hospital.countDocuments(filter),
  ]);
  return response.json({
    items: hospitals.map(serializeAdminHospital),
    pagination: { page, limit, totalItems, totalPages: Math.ceil(totalItems / limit) },
  });
}

async function decideHospitalVerification(request, response) {
  const { decision, reason } = request.body;
  const verificationStatus = decision === "approve"
    ? "verified"
    : decision === "reject"
      ? "rejected"
      : "pending";
  const current = await Hospital.findById(request.params.id);
  if (!current) {
    throw new AppError(404, "Hospital not found");
  }
  if (current.verificationStatus === verificationStatus
    && (decision !== "reject" || !current.isActive)
    && (decision !== "request_documents" || current.verificationNotes === reason)) {
    return response.json({ hospital: serializeAdminHospital(current) });
  }
  const updates = {
    verificationStatus,
    verificationNotes: reason || "",
  };
  if (decision === "reject") {
    updates.isActive = false;
  }
  const hospital = await Hospital.findOneAndUpdate(
    { _id: current._id, verificationStatus: current.verificationStatus },
    { $set: updates },
    { new: true, runValidators: true },
  );
  if (!hospital) {
    throw new AppError(409, "Hospital verification changed while you were reviewing it. Reload and try again.");
  }

  let linkedAccount = null;
  if (hospital.legacyOrganization) {
    linkedAccount = await User.findById(hospital.legacyOrganization).select("+tokenVersion");
    if (linkedAccount && ["hospital", "blood_bank"].includes(linkedAccount.role)) {
      linkedAccount.verificationStatus = verificationStatus;
      if (decision === "reject") {
        linkedAccount.isActive = false;
        linkedAccount.tokenVersion += 1;
      }
      await linkedAccount.save();
    }
  }

  const accountStatus = hospital.isActive && linkedAccount?.isActive !== false ? "active" : "suspended";
  await HospitalStaff.updateMany({ hospitalId: hospital._id }, { $set: { accountStatus } });
  const auditWarning = await recordAdminAuditEvent({
    actor: request.user._id,
    action: decision === "request_documents"
      ? "hospital_additional_documents"
      : "hospital_verification_decision",
    resourceType: "hospital",
    resourceId: hospital._id,
    fromValue: current.verificationStatus,
    toValue: decision === "approve"
      ? "approved"
      : decision === "reject"
        ? "rejected"
        : "additional_documents_requested",
  });
  const notificationRecipient = linkedAccount?._id || hospital.createdBy;
  const notificationWarning = notificationRecipient
    ? await notifyAfterAction(() => createUserNotifications({
      recipientIds: [notificationRecipient],
      actorId: request.user._id,
      type: decision === "approve" ? "hospital_verified" : "hospital_rejected",
      title: decision === "approve"
        ? "Hospital listing approved"
        : decision === "reject"
          ? "Hospital listing not approved"
          : "Additional hospital documents requested",
      message: decision === "approve"
        ? "An administrator approved your hospital listing."
        : decision === "reject"
          ? "An administrator did not approve your hospital listing."
          : "An administrator requested additional hospital information or documents.",
      resourceType: "hospital",
      resourceId: hospital._id,
      eventKey: `hospital-verification:${hospital._id}:${decision}:${hospital.updatedAt.getTime()}`,
    }))
    : null;
  return response.json({
    hospital: serializeAdminHospital(hospital),
    ...(notificationWarning ? { notificationWarning } : {}),
    ...(auditWarning ? { auditWarning } : {}),
  });
}

async function updateHospitalVerification(request, response) {
  request.body.decision = request.body.verificationStatus === "verified" ? "approve" : "reject";
  return decideHospitalVerification(request, response);
}

async function listHospitalStaff(request, response) {
  const hospital = await Hospital.findById(request.params.id).select("_id");
  if (!hospital) {
    throw new AppError(404, "Hospital not found");
  }
  const staff = await HospitalStaff.find({ hospitalId: hospital._id })
    .populate("userId", "fullName email isActive")
    .sort({ createdAt: -1 })
    .lean();
  return response.json({
    items: staff.map((record) => ({
      id: record._id,
      userId: record.userId?._id || null,
      fullName: record.userId?.fullName || null,
      email: record.userId?.email || null,
      permissions: record.permissions,
      accountStatus: record.accountStatus,
    })),
  });
}

async function assignHospitalStaff(request, response) {
  const hospital = await Hospital.findById(request.params.id);
  if (!hospital) {
    throw new AppError(404, "Hospital not found");
  }
  const user = await User.findOne({
    email: request.body.email.trim().toLowerCase(),
    isActive: true,
  }).select("_id email role");
  if (!user || !["hospital", "blood_bank"].includes(user.role)) {
    throw new AppError(404, "An active hospital account with that email was not found");
  }

  const selectedPermissions = request.body.permissions || ["requests:read", "requests:verify", "requests:update"];
  if (selectedPermissions.some((permission) => !permissions.includes(permission))) {
    throw new AppError(400, "One or more hospital permissions are not supported");
  }
  const existing = await HospitalStaff.findOne({ userId: user._id });
  if (existing && existing.hospitalId.toString() !== hospital._id.toString()) {
    throw new AppError(409, "This account is already assigned to another hospital");
  }
  const accountStatus = hospital.verificationStatus === "verified" && hospital.isActive
    ? "active"
    : "pending";
  const staff = await HospitalStaff.findOneAndUpdate(
    { userId: user._id },
    {
      $set: {
        hospitalId: hospital._id,
        permissions: selectedPermissions,
        accountStatus,
        assignedBy: request.user._id,
      },
    },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
  const auditWarning = await recordAdminAuditEvent({
    actor: request.user._id,
    action: "hospital_staff_assignment",
    resourceType: "hospital_staff",
    resourceId: staff._id,
    fromValue: existing?.accountStatus || null,
    toValue: accountStatus,
  });
  return response.status(existing ? 200 : 201).json({
    staff: {
      id: staff._id,
      userId: user._id,
      email: user.email,
      hospitalId: hospital._id,
      permissions: staff.permissions,
      accountStatus: staff.accountStatus,
    },
    ...(auditWarning ? { auditWarning } : {}),
  });
}

module.exports = {
  assignHospitalStaff,
  decideHospitalVerification,
  listAdminHospitals,
  listHospitalStaff,
  updateHospitalVerification,
};
