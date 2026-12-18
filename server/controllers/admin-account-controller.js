const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const { User } = require("../models/User");
const { Hospital } = require("../models/Hospital");
const { HospitalStaff } = require("../models/HospitalStaff");
const { recordAdminAuditEvent } = require("../services/admin-audit-service");
const AppError = require("../utils/app-error");

const passwordCost = 12;
const commonRoles = ["user", "donor", "requester", "volunteer"];
const hospitalPermissions = ["requests:read", "requests:verify", "requests:update", "bloodBank:update", "donations:read"];

function serializeHospitalAccount(user, hospital) {
  return {
    id: user._id,
    hospitalId: hospital._id,
    hospitalName: hospital.hospitalName,
    registrationNumber: hospital.registrationNumber || null,
    email: user.email,
    phone: user.phone || null,
    address: hospital.address || null,
    city: hospital.city || null,
    isActive: Boolean(user.isActive && hospital.isActive),
    verificationStatus: hospital.verificationStatus,
    createdAt: user.createdAt,
  };
}

async function listAdminUsers(request, response) {
  const page = Number(request.query.page) || 1;
  const limit = Number(request.query.limit) || 20;
  const filter = { role: { $in: commonRoles }, isDemo: { $ne: true } };
  if (request.query.q) {
    const escaped = request.query.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [
      { fullName: { $regex: escaped, $options: "i" } },
      { email: { $regex: escaped, $options: "i" } },
    ];
  }
  if (request.query.status) {
    filter.isActive = request.query.status === "active";
  }

  const [users, totalItems] = await Promise.all([
    User.find(filter)
      .select("fullName email role isActive isDemo createdAt")
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
  ]);
  return response.json({
    items: users.map((user) => ({
      id: user._id,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      isDemo: Boolean(user.isDemo),
      createdAt: user.createdAt,
    })),
    pagination: { page, limit, totalItems, totalPages: Math.ceil(totalItems / limit) },
  });
}

async function listHospitalAccounts(_request, response) {
  const staffRecords = await HospitalStaff.find({})
    .populate({
      path: "userId",
      match: { role: "hospital", isDemo: { $ne: true } },
      select: "email phone isActive createdAt",
    })
    .populate("hospitalId", "hospitalName address city isActive")
    .sort({ createdAt: -1 })
    .lean();
  const items = staffRecords
    .filter((record) => record.userId && record.hospitalId)
    .map((record) => ({
      ...serializeHospitalAccount(record.userId, record.hospitalId),
      accountStatus: record.accountStatus,
    }));
  return response.json({ items });
}

async function createHospitalAccount(request, response) {
  const email = request.body.email.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(request.body.password, passwordCost);
  const session = await mongoose.startSession();
  let user;
  let hospital;

  try {
    await session.withTransaction(async () => {
      if (await User.exists({ email }).session(session)) {
        throw new AppError(409, "An account with this email already exists");
      }

      [user] = await User.create([{
        fullName: request.body.hospitalName.trim(),
        email,
        passwordHash,
        role: "hospital",
        phone: request.body.phone.trim(),
        city: request.body.city.trim(),
        organizationName: request.body.hospitalName.trim(),
        verificationStatus: "pending",
        isActive: true,
      }], { session });
      [hospital] = await Hospital.create([{
        hospitalName: request.body.hospitalName.trim(),
        address: request.body.address.trim(),
        city: request.body.city.trim(),
        contactNumber: request.body.phone.trim(),
        officialEmail: email,
        registrationNumber: request.body.registrationNumber?.trim(),
        verificationStatus: "pending",
        isActive: true,
        createdBy: request.user._id,
        legacyOrganization: user._id,
      }], { session });
      await HospitalStaff.create([{
        userId: user._id,
        hospitalId: hospital._id,
        permissions: hospitalPermissions,
        accountStatus: "active",
        assignedBy: request.user._id,
      }], { session });
    });
  } finally {
    await session.endSession();
  }

  const auditWarning = await recordAdminAuditEvent({
    actor: request.user._id,
    action: "hospital_account_create",
    resourceType: "hospital",
    resourceId: hospital._id,
    toValue: "active",
  });
  return response.status(201).json({
    account: serializeHospitalAccount(user, hospital),
    ...(auditWarning ? { auditWarning } : {}),
  });
}

async function updateHospitalAccount(request, response) {
  const editableFields = ["hospitalName", "email", "phone", "address", "city", "registrationNumber", "password", "isActive"];
  if (!editableFields.some((field) => request.body[field] !== undefined)) {
    throw new AppError(400, "Provide at least one hospital account field to update");
  }

  const session = await mongoose.startSession();
  let user;
  let hospital;
  let previousActive;

  try {
    await session.withTransaction(async () => {
      user = await User.findOne({ _id: request.params.id, role: "hospital" })
        .select("+tokenVersion")
        .session(session);
      if (!user) {
        throw new AppError(404, "Hospital account not found");
      }
      hospital = await Hospital.findOne({ legacyOrganization: user._id }).session(session);
      const staff = await HospitalStaff.findOne({ userId: user._id }).session(session);
      if (!hospital || !staff) {
        throw new AppError(409, "Hospital account is missing its hospital assignment");
      }

      previousActive = Boolean(user.isActive && hospital.isActive);
      const previousEmail = user.email;
      const { hospitalName, email, phone, address, city, registrationNumber, password, isActive } = request.body;
      if (email && email !== user.email) {
        const duplicate = await User.exists({ email, _id: { $ne: user._id } }).session(session);
        if (duplicate) {
          throw new AppError(409, "An account with this email already exists");
        }
        user.email = email.trim().toLowerCase();
        hospital.officialEmail = user.email;
      }
      if (hospitalName !== undefined) {
        user.fullName = hospitalName.trim();
        user.organizationName = hospitalName.trim();
        hospital.hospitalName = hospitalName.trim();
      }
      if (phone !== undefined) {
        user.phone = phone.trim();
        hospital.contactNumber = phone.trim();
      }
      if (city !== undefined) {
        user.city = city.trim();
        hospital.city = city.trim();
      }
      if (address !== undefined) {
        hospital.address = address.trim();
      }
      if (registrationNumber !== undefined) {
        hospital.registrationNumber = registrationNumber.trim();
      }
      if (password) {
        user.passwordHash = await bcrypt.hash(password, passwordCost);
        user.passwordResetTokenHash = undefined;
        user.passwordResetExpiresAt = undefined;
      }
      if (isActive !== undefined) {
        user.isActive = isActive;
        hospital.isActive = isActive;
      }
      const isAccountActive = Boolean(user.isActive && hospital.isActive);
      staff.accountStatus = isAccountActive ? "active" : "suspended";
      if (previousActive !== isAccountActive || user.email !== previousEmail || password) {
        user.tokenVersion += 1;
      }

      await user.save({ session });
      await hospital.save({ session });
      await staff.save({ session });
    });
  } finally {
    await session.endSession();
  }

  const currentActive = Boolean(user.isActive && hospital.isActive);
  const action = previousActive === currentActive ? "hospital_account_update" : "hospital_account_status";
  const auditWarning = await recordAdminAuditEvent({
    actor: request.user._id,
    action,
    resourceType: "hospital",
    resourceId: hospital._id,
    fromValue: action === "hospital_account_status" ? (previousActive ? "active" : "inactive") : null,
    toValue: action === "hospital_account_status" ? (currentActive ? "active" : "inactive") : "updated",
  });
  return response.json({
    account: serializeHospitalAccount(user, hospital),
    ...(auditWarning ? { auditWarning } : {}),
  });
}

module.exports = {
  createHospitalAccount,
  listAdminUsers,
  listHospitalAccounts,
  updateHospitalAccount,
};
