const { User } = require("../models/User");
const { Hospital } = require("../models/Hospital");
const { HospitalStaff } = require("../models/HospitalStaff");
const { AdminAuditEvent } = require("../models/AdminAuditEvent");
const { recordAdminAuditEvent } = require("../services/admin-audit-service");
const { createUserNotifications, notifyAfterAction } = require("../services/notification-service");
const AppError = require("../utils/app-error");

async function listOrganizations(request, response) {
  const page = Number(request.query.page) || 1;
  const limit = Number(request.query.limit) || 20;
  const filter = {
    role: { $in: ["hospital", "blood_bank"] },
    verificationStatus: request.query.status || "pending",
  };
  const [organizations, totalItems] = await Promise.all([
    User.find(filter)
      .select("organizationName email phone city role verificationStatus isActive isDemo createdAt")
      .sort({ createdAt: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
  ]);

  return response.json({
    items: organizations.map((organization) => ({
      id: organization._id,
      organizationName: organization.organizationName || "Unnamed organization",
      email: organization.email,
      phone: organization.phone || null,
      city: organization.city || null,
      role: organization.role,
      verificationStatus: organization.verificationStatus,
      isActive: organization.isActive,
      isDemo: Boolean(organization.isDemo),
      createdAt: organization.createdAt,
    })),
    pagination: {
      page,
      limit,
      totalItems,
      totalPages: Math.ceil(totalItems / limit),
    },
  });
}

async function listAdminAuditEvents(request, response) {
  const page = Number(request.query.page) || 1;
  const limit = Number(request.query.limit) || 20;
  const filter = request.query.action ? { action: request.query.action } : {};
  const [events, totalItems] = await Promise.all([
    AdminAuditEvent.find(filter)
      .populate("actor", "fullName")
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    AdminAuditEvent.countDocuments(filter),
  ]);

  return response.json({
    items: events.map((event) => ({
      id: event._id,
      actor: event.actor
        ? { id: event.actor._id, name: event.actor.fullName }
        : null,
      action: event.action,
      resourceType: event.resourceType,
      resourceId: event.resourceId,
      fromValue: event.fromValue,
      toValue: event.toValue,
      createdAt: event.createdAt,
    })),
    pagination: {
      page,
      limit,
      totalItems,
      totalPages: Math.ceil(totalItems / limit),
    },
  });
}

async function updateOrganizationVerification(request, response) {
  const { verificationStatus } = request.body;
  if (!["verified", "rejected"].includes(verificationStatus)) {
    throw new AppError(400, "verificationStatus must be verified or rejected");
  }

  const current = await User.findOne({
    _id: request.params.id,
    role: { $in: ["hospital", "blood_bank"] },
  });
  if (!current) {
    throw new AppError(404, "Organization account not found");
  }
  if (current.verificationStatus === verificationStatus) {
    return response.json({ user: current.toJSON() });
  }

  const user = await User.findOneAndUpdate(
    {
      _id: current._id,
      verificationStatus: current.verificationStatus,
    },
    { $set: { verificationStatus } },
    { new: true, runValidators: true },
  );

  if (!user) {
    throw new AppError(409, "Organization verification changed while you were reviewing it. Reload and try again.");
  }

  if (user.organizationName?.trim()) {
    const hospital = await Hospital.findOneAndUpdate(
      { legacyOrganization: user._id },
      {
        $set: { verificationStatus, isActive: user.isActive },
        $setOnInsert: {
          hospitalName: user.organizationName,
          city: user.city,
          contactNumber: user.phone,
          bloodBankAvailable: user.role === "blood_bank",
          createdBy: user._id,
          legacyOrganization: user._id,
          isDemo: Boolean(user.isDemo),
        },
      },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    );
    await HospitalStaff.findOneAndUpdate(
      { userId: user._id },
      {
        $set: {
          hospitalId: hospital._id,
          accountStatus: verificationStatus === "verified" ? "active" : verificationStatus === "rejected" ? "suspended" : "pending",
          permissions: ["requests:read", "requests:verify", "requests:update", "bloodBank:update", "donations:read"],
          assignedBy: request.user._id,
        },
      },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    );
  }

  const auditWarning = await recordAdminAuditEvent({
    actor: request.user._id,
    action: "organization_verification",
    resourceType: "organization",
    resourceId: user._id,
    fromValue: current.verificationStatus,
    toValue: verificationStatus,
  });
  const notificationWarning = await notifyAfterAction(() => createUserNotifications({
    recipientIds: [user._id],
    actorId: request.user._id,
    type: verificationStatus === "verified" ? "organization_verified" : "organization_rejected",
    title: verificationStatus === "verified" ? "Organization account verified" : "Organization account not approved",
    message: verificationStatus === "verified"
      ? "An administrator verified your organization account. Verified organization features are now available."
      : "An administrator did not approve your organization account. Contact support for next steps.",
    resourceType: "organization",
    resourceId: user._id,
    eventKey: `organization-verification:${user._id}:${verificationStatus}:${user.updatedAt.getTime()}`,
  }));
  return response.json({
    user: user.toJSON(),
    ...(notificationWarning ? { notificationWarning } : {}),
    ...(auditWarning ? { auditWarning } : {}),
  });
}

module.exports = {
  listAdminAuditEvents,
  listOrganizations,
  updateOrganizationVerification,
};
