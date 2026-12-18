const crypto = require("node:crypto");
const mongoose = require("mongoose");
const { BloodRequest } = require("../models/BloodRequest");
const { Hospital } = require("../models/Hospital");
const { User } = require("../models/User");
const { DonorResponse } = require("../models/DonorResponse");
const { VolunteerResponse } = require("../models/VolunteerResponse");
const {
  canEscalateRequestPriority,
  canUpdateRequestStatus,
  canViewRequest,
  requestIsOwnedBy,
} = require("../utils/request-access");
const { getRequestResponses } = require("./donor-controller");
const { getRequestVolunteerResponses } = require("./volunteer-controller");
const {
  createUserNotifications,
  notifyActiveAdminsOfEmergency,
  notifyAfterAction,
} = require("../services/notification-service");
const { recordAdminAuditEvent } = require("../services/admin-audit-service");
const { analyzeBloodRequest } = require("../services/verification-analysis-service");
const AppError = require("../utils/app-error");

const guestTrackingTtlMs = 30 * 24 * 60 * 60 * 1000;

function scheduleBloodRequestAnalysis(requestId) {
  if (mongoose.connection.readyState !== 1) {
    return;
  }
  setImmediate(() => {
    analyzeBloodRequest({ requestId, triggerSource: "request_created" })
      .catch((error) => console.error("Background blood request assessment failed:", error.message));
  });
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function publicRequestRecord(request, includePrivate) {
  const record = {
    id: request._id,
    bloodGroup: request.bloodGroup,
    component: request.component,
    quantity: request.quantity,
    priority: request.priority,
    city: request.city,
    hospitalName: request.hospitalName || null,
    hospitalId: request.hospitalId || null,
    hospitalVerificationStatus: request.hospitalVerificationStatus || "pending",
    workflowStatus: request.workflowStatus || "submitted",
    requiredBy: request.requiredBy || null,
    status: request.status,
    isDemo: Boolean(request.isDemo),
    createdAt: request.createdAt,
    updatedAt: request.updatedAt,
    statusHistory: (request.statusHistory || []).map((item) => ({
      status: item.status,
      changedAt: item.changedAt,
      ...(includePrivate && item.note ? { note: item.note } : {}),
    })),
  };

  if (includePrivate) {
    record.requesterName = request.requester?.fullName || null;
    record.patientReference = request.patientReference || null;
    record.patientName = request.patientName || null;
    record.contactPhone = request.contactPhone || null;
    record.guestPatientName = request.guestPatientName || null;
    record.guestContactPhone = request.guestContactPhone || null;
    record.notes = request.notes || null;
    record.hospitalVerificationNotes = request.hospitalVerificationNotes || null;
    record.priorityHistory = (request.priorityHistory || []).map((item) => {
      const actor = item.actor;
      const isPopulated = actor && actor.fullName !== undefined;
      return {
        fromPriority: item.fromPriority || null,
        toPriority: item.toPriority,
        actor: isPopulated
          ? { id: actor._id, name: actor.fullName, role: actor.role }
          : { id: actor?.toString() || null, name: null, role: null },
        reason: item.reason,
        changedAt: item.changedAt,
      };
    });
  }
  return record;
}

async function notifyRequestParticipants(bloodRequest, actorId, type, title, message, eventKey) {
  const [donorIds, volunteerIds] = await Promise.all([
    DonorResponse.distinct("donor", { request: bloodRequest._id, status: "interested" }),
    VolunteerResponse.distinct("volunteer", { request: bloodRequest._id, status: "interested" }),
  ]);
  return createUserNotifications({
    recipientIds: [bloodRequest.requester, ...donorIds, ...volunteerIds],
    actorId,
    type,
    title,
    message,
    resourceType: "blood_request",
    resourceId: bloodRequest._id,
    eventKey,
  });
}

function buildBloodRequestFilter(user, query) {
  const filter = { isDemo: { $ne: true } };
  const donorVisibleRequests = {
    status: { $in: ["open", "in_progress"] },
    hospitalVerificationStatus: "verified",
    workflowStatus: { $in: ["verified", "donor_response_received", "blood_arranged"] },
  };
  if (query.mine && ["user", "donor", "requester", "volunteer"].includes(user.role)) {
    filter.requester = user._id;
    if (query.status) {
      filter.status = query.status;
    }
  } else if (user.role === "user") {
    filter.$or = [
      donorVisibleRequests,
      { requester: user._id },
    ];
    if (query.status) {
      filter.status = query.status;
    }
  } else if (["donor", "volunteer"].includes(user.role)) {
    Object.assign(filter, donorVisibleRequests);
  } else {
    if (user.role !== "admin") {
      filter.requester = user._id;
    }
    if (query.status) {
      filter.status = query.status;
    }
  }

  for (const field of ["bloodGroup", "component", "priority"]) {
    if (query[field]) {
      filter[field] = query[field];
    }
  }
  if (query.city) {
    filter.city = { $regex: escapeRegex(query.city.trim()), $options: "i" };
  }
  if (query.hospitalName) {
    filter.hospitalName = { $regex: escapeRegex(query.hospitalName.trim()), $options: "i" };
  }
  return filter;
}

async function resolveHospitalRecord(data) {
  if (!data.hospitalId) {
    throw new AppError(400, "Select an active, verified hospital from the suggestions");
  }
  const hospital = await Hospital.findOne({
    _id: data.hospitalId,
    isActive: true,
    verificationStatus: "verified",
  });
  if (!hospital) {
    throw new AppError(400, "Choose an active, verified hospital from the suggestions");
  }
  return hospital;
}

async function listBloodRequests(request, response) {
  const page = Number(request.query.page) || 1;
  const limit = Number(request.query.limit) || 20;
  const filter = buildBloodRequestFilter(request.user, request.query);

  const pipeline = [
      { $match: filter },
      {
        $addFields: {
          priorityOrder: {
            $switch: {
              branches: [
                { case: { $eq: ["$priority", "emergency"] }, then: 0 },
                { case: { $eq: ["$priority", "urgent"] }, then: 1 },
              ],
              default: 2,
            },
          },
        },
      },
      { $sort: { priorityOrder: 1, createdAt: -1 } },
      { $skip: (page - 1) * limit },
      { $limit: limit },
      { $project: { priorityOrder: 0 } },
  ];
  if (request.user.role === "admin") {
    pipeline.push(
      {
        $lookup: {
          from: User.collection.name,
          localField: "requester",
          foreignField: "_id",
          as: "requesterRecord",
        },
      },
      { $addFields: { requesterName: { $arrayElemAt: ["$requesterRecord.fullName", 0] } } },
      { $project: { requesterRecord: 0 } },
    );
  }

  const [items, totalItems] = await Promise.all([
    BloodRequest.aggregate(pipeline),
    BloodRequest.countDocuments(filter),
  ]);

  return response.json({
    items: items.map((item) => ({
      ...publicRequestRecord(item, false),
      ...(request.user.role === "admin" ? { requesterName: item.requesterName || null } : {}),
    })),
    pagination: {
      page,
      limit,
      totalItems,
      totalPages: Math.ceil(totalItems / limit),
    },
  });
}

async function createBloodRequest(request, response) {
  const data = request.body;
  const userIsHospital = request.user.role === "hospital";
  const priority = data.priority || "standard";
  const priorityReason = data.priorityReason?.trim();
  if (priorityReason && (priorityReason.length < 10 || priorityReason.length > 300)) {
    throw new AppError(400, "A priority reason must be between 10 and 300 characters");
  }
  const linkedHospital = userIsHospital
    ? await Hospital.findOne({
      legacyOrganization: request.user._id,
      isActive: true,
      verificationStatus: "verified",
    })
    : await resolveHospitalRecord(data);
  if (userIsHospital && !linkedHospital) {
    throw new AppError(403, "This hospital account is not linked to a verified hospital record");
  }
  const bloodRequest = await BloodRequest.create({
    requester: request.user._id,
    createdByRole: userIsHospital
      ? "hospital"
      : request.user.role === "user"
        ? "user"
        : "requester",
    bloodGroup: data.bloodGroup,
    component: data.component,
    quantity: data.quantity,
    priority,
    city: linkedHospital?.city || data.city.trim(),
    hospitalName: userIsHospital ? request.user.organizationName : linkedHospital.hospitalName,
    hospitalNameSnapshot: linkedHospital.hospitalName,
    hospitalId: linkedHospital._id,
    hospitalVerificationStatus: "pending",
    workflowStatus: "pending_hospital_verification",
    patientReference: data.patientReference?.trim(),
    patientName: data.patientName?.trim(),
    contactPhone: data.contactPhone?.trim(),
    requiredBy: data.requiredBy,
    notes: data.notes?.trim(),
    status: "open",
    statusHistory: [{
      status: "open",
      actor: request.user._id,
      note: "Request created",
      changedAt: new Date(),
    }],
    priorityHistory: priority === "standard" ? [] : [{
      toPriority: priority,
      actor: request.user._id,
      ...(priorityReason ? { reason: priorityReason } : {}),
    }],
  });
  scheduleBloodRequestAnalysis(bloodRequest._id);
  const notificationWarning = priority === "emergency"
    ? await notifyAfterAction(() => notifyActiveAdminsOfEmergency({
      actorId: request.user._id,
      title: "Emergency-priority request needs review",
      message: "A request was marked emergency priority. This internal alert does not contact emergency services or assign responders. For immediate danger, contact local emergency services directly.",
      resourceId: bloodRequest._id,
      eventKey: `emergency-attention:${bloodRequest._id}:created`,
    }))
    : null;

  return response.status(201).json({
    request: publicRequestRecord(bloodRequest, true),
    ...(notificationWarning ? { notificationWarning } : {}),
  });
}

function hashGuestTrackingToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

async function createGuestBloodRequest(request, response) {
  const data = request.body;
  const priority = data.priority || "standard";
  const priorityReason = data.priorityReason?.trim();
  if (priorityReason && (priorityReason.length < 10 || priorityReason.length > 300)) {
    throw new AppError(400, "A priority reason must be between 10 and 300 characters");
  }

  const trackingToken = crypto.randomBytes(32).toString("hex");
  const trackingExpiresAt = new Date(Date.now() + guestTrackingTtlMs);
  const linkedHospital = await resolveHospitalRecord(data);
  const bloodRequest = await BloodRequest.create({
    createdByRole: "requester",
    bloodGroup: data.bloodGroup,
    component: data.component,
    quantity: data.quantity,
    priority,
    city: linkedHospital?.city || data.city.trim(),
    hospitalName: linkedHospital.hospitalName,
    hospitalNameSnapshot: linkedHospital.hospitalName,
    hospitalId: linkedHospital._id,
    hospitalVerificationStatus: "pending",
    workflowStatus: "pending_hospital_verification",
    guestPatientName: data.patientName.trim(),
    guestContactPhone: data.contactPhone.trim(),
    guestTrackingTokenHash: hashGuestTrackingToken(trackingToken),
    guestAccessExpiresAt: trackingExpiresAt,
    requiredBy: data.requiredBy,
    status: "open",
    statusHistory: [{
      status: "open",
      note: "Guest request created",
      changedAt: new Date(),
    }],
    priorityHistory: priority === "standard" ? [] : [{
      toPriority: priority,
      ...(priorityReason ? { reason: priorityReason } : {}),
    }],
  });
  scheduleBloodRequestAnalysis(bloodRequest._id);

  const notificationWarning = priority === "emergency"
    ? await notifyAfterAction(() => notifyActiveAdminsOfEmergency({
      title: "Emergency-priority guest request needs review",
      message: "A guest blood request was marked emergency priority. This internal alert does not contact emergency services or assign responders. For immediate danger, contact local emergency services directly.",
      resourceId: bloodRequest._id,
      eventKey: `emergency-attention:${bloodRequest._id}:guest-created`,
    }))
    : null;

  return response.status(201).json({
    request: publicRequestRecord(bloodRequest, false),
    trackingToken,
    trackingExpiresAt,
    ...(notificationWarning ? { notificationWarning } : {}),
  });
}

async function trackGuestBloodRequest(request, response) {
  const bloodRequest = await BloodRequest.findOne({
    guestTrackingTokenHash: hashGuestTrackingToken(request.body.token),
    guestAccessExpiresAt: { $gt: new Date() },
    requester: { $exists: false },
  })
    .select("+guestTrackingTokenHash +guestAccessExpiresAt")
    .populate("priorityHistory.actor", "fullName role")
    .lean();

  if (!bloodRequest) {
    throw new AppError(404, "Tracking link is invalid or has expired");
  }

  const [donorResponses, volunteerResponses] = await Promise.all([
    getRequestResponses(bloodRequest._id),
    getRequestVolunteerResponses(bloodRequest._id),
  ]);
  return response.json({
    request: {
      ...publicRequestRecord(bloodRequest, true),
      canCancel: ["open", "in_progress"].includes(bloodRequest.status),
    },
    responses: donorResponses,
    volunteerResponses,
    trackingExpiresAt: bloodRequest.guestAccessExpiresAt,
  });
}

async function cancelGuestBloodRequest(request, response) {
  const tokenHash = hashGuestTrackingToken(request.body.token);
  const current = await BloodRequest.findOne({
    _id: request.params.id,
    guestTrackingTokenHash: tokenHash,
    guestAccessExpiresAt: { $gt: new Date() },
    requester: { $exists: false },
  }).select("+guestTrackingTokenHash +guestAccessExpiresAt");

  if (!current) {
    throw new AppError(404, "Tracking link is invalid or has expired");
  }
  if (!["open", "in_progress"].includes(current.status)) {
    throw new AppError(409, "This request can no longer be cancelled");
  }

  const updated = await BloodRequest.findOneAndUpdate(
    {
      _id: current._id,
      status: current.status,
      guestTrackingTokenHash: tokenHash,
      guestAccessExpiresAt: { $gt: new Date() },
    },
    {
      $set: { status: "cancelled", workflowStatus: "cancelled" },
      $push: {
        statusHistory: {
          $each: [{
            status: "cancelled",
            note: "Cancelled by requester through secure tracking link",
            changedAt: new Date(),
          }],
          $slice: -20,
        },
      },
    },
    { new: true, runValidators: true },
  );
  if (!updated) {
    throw new AppError(409, "The request changed while you were cancelling it. Refresh and try again.");
  }

  return response.json({ request: publicRequestRecord(updated, true) });
}

async function getBloodRequest(request, response) {
  const bloodRequest = await BloodRequest.findOne({
    _id: request.params.id,
    isDemo: { $ne: true },
  })
    .populate("requester", "fullName")
    .populate("priorityHistory.actor", "fullName role")
    .lean();
  if (!bloodRequest) {
    throw new AppError(404, "Blood request not found");
  }

  const hasDonorAccess = ["user", "donor", "requester"].includes(request.user.role);
  const isOwner = requestIsOwnedBy(request.user, bloodRequest);
  const isDonor = hasDonorAccess && !isOwner;
  const isVolunteer = request.user.role === "volunteer";
  const myResponse = hasDonorAccess
    ? await DonorResponse.findOne({ request: bloodRequest._id, donor: request.user._id }).select("status")
    : null;
  const myVolunteerResponse = isVolunteer
    ? await VolunteerResponse.findOne({ request: bloodRequest._id, volunteer: request.user._id }).select("status sharePhone")
    : null;
  if (!canViewRequest(request.user, bloodRequest, Boolean(myResponse || myVolunteerResponse))) {
    throw new AppError(404, "Blood request not found");
  }

  const record = publicRequestRecord(bloodRequest, isOwner || (!hasDonorAccess && !isVolunteer));
  record.isOwner = isOwner;
  if (hasDonorAccess && !isOwner) {
    record.myResponseStatus = myResponse?.status || null;
  }
  if (isVolunteer) {
    record.myVolunteerResponseStatus = myVolunteerResponse?.status || null;
    record.myVolunteerSharePhone = myVolunteerResponse?.sharePhone || false;
  }
  if (isOwner || request.user.role === "admin") {
    record.canCancel = isOwner || request.user.role === "admin";
    record.canUpdateStatus = request.user.role === "admin"
      || (isOwner && request.user.role === "hospital");
    record.canEscalate = canEscalateRequestPriority(request.user, bloodRequest);
    record.responses = await getRequestResponses(bloodRequest._id);
    record.volunteerResponses = await getRequestVolunteerResponses(bloodRequest._id);
  }
  return response.json({ request: record });
}

async function updateRequestStatus(request, response) {
  const current = await BloodRequest.findById(request.params.id);
  if (!current) {
    throw new AppError(404, "Blood request not found");
  }
  if (!canUpdateRequestStatus(request.user, current, request.body.status)) {
    throw new AppError(403, "You are not allowed to make that status change");
  }

  const updated = await BloodRequest.findOneAndUpdate(
    { _id: current._id, status: current.status },
    {
      $set: {
        status: request.body.status,
        ...(request.body.status === "cancelled"
          ? { workflowStatus: "cancelled" }
          : request.body.status === "fulfilled"
            ? { workflowStatus: "completed" }
            : {}),
      },
      $push: {
        statusHistory: {
          $each: [{
            status: request.body.status,
            actor: request.user._id,
            note: request.body.note?.trim(),
            changedAt: new Date(),
          }],
          $slice: -20,
        },
      },
    },
    { new: true, runValidators: true },
  );

  if (!updated) {
    throw new AppError(409, "The request changed while you were updating it. Reload and try again.");
  }
  const auditWarning = request.user.role === "admin"
    ? await recordAdminAuditEvent({
      actor: request.user._id,
      action: "request_status_change",
      resourceType: "blood_request",
      resourceId: updated._id,
      fromValue: current.status,
      toValue: updated.status,
    })
    : null;
  const notificationWarning = await notifyAfterAction(() => notifyRequestParticipants(
    updated,
    request.user._id,
    "request_status",
    "Blood request status changed",
    `A blood request you're involved with is now marked ${updated.status.replace("_", " ")}.`,
    `request-status:${updated._id}:${updated.status}:${updated.updatedAt.getTime()}`,
  ));
  return response.json({
    request: publicRequestRecord(updated, true),
    ...(notificationWarning ? { notificationWarning } : {}),
    ...(auditWarning ? { auditWarning } : {}),
  });
}

async function updateRequestPriority(request, response) {
  const current = await BloodRequest.findById(request.params.id);
  if (!current) {
    throw new AppError(404, "Blood request not found");
  }
  if (!canEscalateRequestPriority(request.user, current)) {
    throw new AppError(403, "You are not allowed to escalate this request");
  }

  const priorityOrder = { standard: 0, urgent: 1, emergency: 2 };
  const nextPriority = request.body.priority;
  const currentPriorityOrder = priorityOrder[current.priority];
  if (currentPriorityOrder === undefined || priorityOrder[nextPriority] <= currentPriorityOrder) {
    throw new AppError(409, "Request priority can only be raised");
  }

  const updated = await BloodRequest.findOneAndUpdate(
    { _id: current._id, status: current.status, priority: current.priority },
    {
      $set: { priority: nextPriority },
      $push: {
        priorityHistory: {
          $each: [{
            fromPriority: current.priority,
            toPriority: nextPriority,
            actor: request.user._id,
            ...(request.body.reason?.trim() ? { reason: request.body.reason.trim() } : {}),
            changedAt: new Date(),
          }],
          $slice: -20,
        },
      },
    },
    { new: true, runValidators: true },
  );

  if (!updated) {
    throw new AppError(409, "The request changed while escalating. Reload and try again.");
  }
  const auditWarning = request.user.role === "admin"
    ? await recordAdminAuditEvent({
      actor: request.user._id,
      action: "request_priority_escalation",
      resourceType: "blood_request",
      resourceId: updated._id,
      fromValue: current.priority,
      toValue: updated.priority,
    })
    : null;
  const notificationWarning = await notifyAfterAction(() => Promise.all([
    notifyRequestParticipants(
      updated,
      request.user._id,
      "request_priority",
      "Blood request priority raised",
      `A blood request you're involved with has been raised to ${updated.priority} priority.`,
      `request-priority:${updated._id}:${updated.priority}:${updated.updatedAt.getTime()}`,
    ),
    ...(updated.priority === "emergency" ? [notifyActiveAdminsOfEmergency({
      actorId: request.user._id,
      title: "Emergency-priority request needs review",
      message: "An active request was raised to emergency priority. This internal alert does not contact emergency services or assign responders. For immediate danger, contact local emergency services directly.",
      resourceId: updated._id,
      eventKey: `emergency-attention:${updated._id}:${updated.updatedAt.getTime()}`,
    })] : []),
  ]));
  return response.json({
    request: publicRequestRecord(updated, true),
    ...(notificationWarning ? { notificationWarning } : {}),
    ...(auditWarning ? { auditWarning } : {}),
  });
}

module.exports = {
  buildBloodRequestFilter,
  cancelGuestBloodRequest,
  createBloodRequest,
  createGuestBloodRequest,
  getBloodRequest,
  listBloodRequests,
  publicRequestRecord,
  trackGuestBloodRequest,
  updateRequestPriority,
  updateRequestStatus,
};
