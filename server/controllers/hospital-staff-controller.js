const { BloodRequest } = require("../models/BloodRequest");
const { Hospital } = require("../models/Hospital");
const { getRequestResponses } = require("./donor-controller");
const { DonorResponse } = require("../models/DonorResponse");
const { createUserNotifications, notifyAfterAction } = require("../services/notification-service");
const { recordAdminAuditEvent } = require("../services/admin-audit-service");
const AppError = require("../utils/app-error");

function staffRequestRecord(request) {
  return {
    id: request._id,
    requesterName: request.requester?.fullName || null,
    patientName: request.patientName || request.guestPatientName || null,
    contactNumber: request.contactPhone || request.guestContactPhone || null,
    bloodGroup: request.bloodGroup,
    component: request.component,
    unitsRequired: request.quantity,
    hospitalName: request.hospitalNameSnapshot || request.hospitalName || null,
    hospitalLocation: request.city,
    requiredDate: request.requiredBy || null,
    emergencyLevel: request.priority,
    status: request.status,
    workflowStatus: request.workflowStatus,
    hospitalVerificationStatus: request.hospitalVerificationStatus,
    verificationNotes: request.hospitalVerificationNotes || null,
    createdAt: request.createdAt,
    updatedAt: request.updatedAt,
  };
}

async function getHospitalDashboard(request, response) {
  const hospitalId = request.hospital._id;
  const realRequests = { hospitalId, isDemo: { $ne: true } };
  const [totalRequests, pendingVerification, verifiedRequests, urgentRequests, completedRequests, recentRequests] = await Promise.all([
    BloodRequest.countDocuments(realRequests),
    BloodRequest.countDocuments({ ...realRequests, hospitalVerificationStatus: "pending" }),
    BloodRequest.countDocuments({ ...realRequests, hospitalVerificationStatus: "verified" }),
    BloodRequest.countDocuments({ ...realRequests, priority: { $in: ["urgent", "emergency"] } }),
    BloodRequest.countDocuments({ ...realRequests, workflowStatus: "completed" }),
    BloodRequest.find(realRequests)
      .select("requester patientName bloodGroup quantity priority workflowStatus hospitalVerificationStatus createdAt")
      .populate("requester", "fullName")
      .sort({ createdAt: -1 })
      .limit(8)
      .lean(),
  ]);

  return response.json({
    hospital: {
      id: request.hospital._id,
      hospitalName: request.hospital.hospitalName,
      verificationStatus: request.hospital.verificationStatus,
    },
    metrics: { totalRequests, pendingVerification, verifiedRequests, urgentRequests, completedRequests },
    recentActivity: recentRequests.map((item) => ({
      id: item._id,
      requesterName: item.requester?.fullName || null,
      patientName: item.patientName || null,
      bloodGroup: item.bloodGroup,
      unitsRequired: item.quantity,
      priority: item.priority,
      workflowStatus: item.workflowStatus,
      hospitalVerificationStatus: item.hospitalVerificationStatus,
      occurredAt: item.createdAt,
    })),
  });
}

async function listHospitalRequests(request, response) {
  const page = Number(request.query.page) || 1;
  const limit = Number(request.query.limit) || 20;
  const filter = { hospitalId: request.hospital._id, isDemo: { $ne: true } };
  if (request.query.status) {
    filter.workflowStatus = request.query.status;
  }
  if (request.query.q) {
    const escaped = request.query.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [
      { patientName: { $regex: escaped, $options: "i" } },
      { bloodGroup: { $regex: `^${escaped}`, $options: "i" } },
    ];
  }

  const [requests, totalItems] = await Promise.all([
    BloodRequest.find(filter)
      .populate("requester", "fullName")
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    BloodRequest.countDocuments(filter),
  ]);
  return response.json({
    items: await Promise.all(requests.map(async (item) => ({
      ...staffRequestRecord(item),
      donorResponses: await getRequestResponses(item._id),
    }))),
    pagination: { page, limit, totalItems, totalPages: Math.ceil(totalItems / limit) },
  });
}

async function reviewHospitalRequest(request, response) {
  const decision = request.body.decision;
  const reason = request.body.reason?.trim();
  const current = await BloodRequest.findOne({
    _id: request.params.id,
    hospitalId: request.hospital._id,
    isDemo: { $ne: true },
  });
  if (!current) {
    throw new AppError(404, "Blood request not found for this hospital");
  }
  if (current.workflowStatus === "completed" || current.workflowStatus === "cancelled") {
    throw new AppError(409, "A completed or cancelled request cannot be reviewed");
  }
  if (decision === "rejected" && (!reason || reason.length < 10)) {
    throw new AppError(400, "Provide a 10 to 300 character reason for rejecting this request");
  }

  const targetStatus = decision === "verified" ? "verified" : "rejected";
  if (current.hospitalVerificationStatus === targetStatus) {
    return response.json({ request: staffRequestRecord(current) });
  }
  if (current.hospitalVerificationStatus !== "pending") {
    throw new AppError(409, "This request has already been reviewed");
  }

  const hasDonorResponses = decision === "verified"
    ? await DonorResponse.exists({ request: current._id, status: "interested" })
    : false;
  const nextWorkflowStatus = decision === "rejected"
    ? "rejected"
    : hasDonorResponses
      ? "donor_response_received"
      : "verified";
  const nextStatus = decision === "rejected"
    ? "cancelled"
    : hasDonorResponses
      ? "in_progress"
      : current.status;
  const updated = await BloodRequest.findOneAndUpdate(
    {
      _id: current._id,
      hospitalId: request.hospital._id,
      hospitalVerificationStatus: "pending",
    },
    {
      $set: {
        hospitalVerificationStatus: targetStatus,
        workflowStatus: nextWorkflowStatus,
        hospitalVerificationNotes: reason || "",
        hospitalVerifiedBy: request.user._id,
        hospitalVerifiedAt: new Date(),
        status: nextStatus,
      },
      $push: {
        statusHistory: {
          status: nextStatus,
          actor: request.user._id,
          note: decision === "rejected" ? `Hospital rejected request: ${reason}` : "Hospital verified request",
          changedAt: new Date(),
        },
      },
    },
    { new: true, runValidators: true },
  );
  if (!updated) {
    throw new AppError(409, "The request changed while it was being reviewed");
  }

  const notificationWarning = updated.requester
    ? await notifyAfterAction(() => createUserNotifications({
    recipientIds: [updated.requester],
    actorId: request.user._id,
    type: decision === "verified" ? "blood_request_verified" : "blood_request_rejected",
    title: decision === "verified" ? "Hospital verified your blood request" : "Hospital could not verify your blood request",
    message: decision === "verified"
      ? "Your request is now visible to donors."
      : "Open your request details to review the hospital's decision.",
    resourceType: "blood_request",
    resourceId: updated._id,
    eventKey: `hospital-request-review:${updated._id}:${targetStatus}:${updated.updatedAt.getTime()}`,
    }))
    : null;
  return response.json({
    request: staffRequestRecord(updated),
    ...(notificationWarning ? { notificationWarning } : {}),
  });
}

async function updateHospitalRequestStatus(request, response) {
  const workflowStatus = request.body.workflowStatus;
  const current = await BloodRequest.findOne({
    _id: request.params.id,
    hospitalId: request.hospital._id,
  });
  if (!current) {
    throw new AppError(404, "Blood request not found for this hospital");
  }
  if (current.hospitalVerificationStatus !== "verified") {
    throw new AppError(409, "Verify this request before updating its coordination status");
  }

  const allowedNext = {
    verified: ["blood_arranged"],
    donor_response_received: ["blood_arranged"],
    blood_arranged: ["completed"],
  };
  if (!allowedNext[current.workflowStatus]?.includes(workflowStatus)) {
    throw new AppError(409, "This request cannot move to that status from its current stage");
  }

  const operationalStatus = workflowStatus === "completed" ? "fulfilled" : "in_progress";
  const updated = await BloodRequest.findOneAndUpdate(
    {
      _id: current._id,
      hospitalId: request.hospital._id,
      workflowStatus: current.workflowStatus,
    },
    {
      $set: { workflowStatus, status: operationalStatus },
      $push: {
        statusHistory: {
          status: operationalStatus,
          actor: request.user._id,
          note: workflowStatus === "completed" ? "Hospital marked request completed" : "Hospital marked blood arranged",
          changedAt: new Date(),
        },
      },
    },
    { new: true, runValidators: true },
  );
  if (!updated) {
    throw new AppError(409, "The request changed while its status was being updated");
  }

  const notificationWarning = updated.requester
    ? await notifyAfterAction(() => createUserNotifications({
    recipientIds: [updated.requester],
    actorId: request.user._id,
    type: "blood_request_status",
    title: workflowStatus === "completed" ? "Blood request completed" : "Blood arranged for your request",
    message: workflowStatus === "completed"
      ? "The hospital marked your request completed."
      : "The hospital updated your request to blood arranged.",
    resourceType: "blood_request",
    resourceId: updated._id,
    eventKey: `hospital-request-status:${updated._id}:${workflowStatus}:${updated.updatedAt.getTime()}`,
    }))
    : null;
  return response.json({
    request: staffRequestRecord(updated),
    ...(notificationWarning ? { notificationWarning } : {}),
  });
}

async function updateHospitalContact(request, response) {
  const updates = {};
  for (const field of ["address", "city", "state", "contactNumber", "bloodBankAvailable"]) {
    if (request.body[field] !== undefined) {
      updates[field] = request.body[field];
    }
  }
  if (Object.keys(updates).length === 0) {
    throw new AppError(400, "Provide at least one hospital contact or location field");
  }
  const hospital = await Hospital.findByIdAndUpdate(
    request.hospital._id,
    { $set: updates },
    { new: true, runValidators: true },
  );
  if (!hospital) {
    throw new AppError(404, "Hospital not found");
  }
  return response.json({
    hospital: {
      id: hospital._id,
      hospitalName: hospital.hospitalName,
      address: hospital.address || null,
      city: hospital.city,
      state: hospital.state || null,
      contactNumber: hospital.contactNumber || null,
      bloodBankAvailable: hospital.bloodBankAvailable,
    },
  });
}

async function reviewAdminBloodRequest(request, response) {
  const current = await BloodRequest.findById(request.params.id).select("hospitalId");
  if (!current) {
    throw new AppError(404, "Blood request not found");
  }
  if (!current.hospitalId) {
    throw new AppError(409, "Link this request to a hospital record before reviewing it");
  }
  request.hospital = { _id: current.hospitalId };
  return reviewHospitalRequest(request, response);
}

async function assignAdminBloodRequestHospital(request, response) {
  const current = await BloodRequest.findById(request.params.id)
    .select("_id hospitalId hospitalName hospitalNameSnapshot status");
  if (!current) {
    throw new AppError(404, "Blood request not found");
  }
  if (current.hospitalId) {
    throw new AppError(409, "This request is already linked to a hospital");
  }
  if (!["open", "in_progress"].includes(current.status)) {
    throw new AppError(409, "Only active requests can be linked to a hospital");
  }
  const requestHospitalName = current.hospitalNameSnapshot || current.hospitalName;
  if (!requestHospitalName?.trim()) {
    throw new AppError(400, "This request has no hospital name to link");
  }

  const hospital = await Hospital.findOne({
    _id: request.body.hospitalId,
    isActive: true,
    verificationStatus: "verified",
  }).select("_id hospitalName");
  if (!hospital) {
    throw new AppError(404, "Choose an active, verified hospital record");
  }

  const updated = await BloodRequest.findOneAndUpdate(
    {
      _id: current._id,
      hospitalId: { $in: [null] },
      status: { $in: ["open", "in_progress"] },
    },
    {
      $set: {
        hospitalId: hospital._id,
        hospitalName: hospital.hospitalName,
        hospitalNameSnapshot: hospital.hospitalName,
        hospitalVerificationStatus: "pending",
        workflowStatus: "pending_hospital_verification",
      },
    },
    { new: true, runValidators: true },
  );
  if (!updated) {
    throw new AppError(409, "This request was linked or changed while you were assigning it");
  }

  const auditWarning = await recordAdminAuditEvent({
    actor: request.user._id,
    action: "request_hospital_assignment",
    resourceType: "blood_request",
    resourceId: updated._id,
    fromValue: "unassigned",
    toValue: hospital._id.toString(),
  });
  return response.json({
    request: {
      ...staffRequestRecord(updated),
      hospitalId: hospital._id,
    },
    ...(auditWarning ? { auditWarning } : {}),
  });
}

module.exports = {
  assignAdminBloodRequestHospital,
  getHospitalDashboard,
  listHospitalRequests,
  reviewAdminBloodRequest,
  reviewHospitalRequest,
  staffRequestRecord,
  updateHospitalContact,
  updateHospitalRequestStatus,
};
