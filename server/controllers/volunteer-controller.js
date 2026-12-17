const { BloodRequest } = require("../models/BloodRequest");
const { VolunteerResponse } = require("../models/VolunteerResponse");
const { createUserNotifications, notifyAfterAction } = require("../services/notification-service");
const AppError = require("../utils/app-error");

async function getMyVolunteerResponses(request, response) {
  const responses = await VolunteerResponse.find({ volunteer: request.user._id })
    .sort({ updatedAt: -1 })
    .limit(100)
    .lean();
  const requests = await BloodRequest.find({
    _id: { $in: responses.map((item) => item.request) },
  }).select("bloodGroup component quantity city priority status createdAt").lean();
  const requestMap = new Map(requests.map((item) => [item._id.toString(), item]));

  return response.json({
    items: responses
      .filter((item) => requestMap.has(item.request.toString()))
      .map((item) => ({
        id: item._id,
        status: item.status,
        sharePhone: item.sharePhone,
        respondedAt: item.updatedAt,
        request: requestMap.get(item.request.toString()),
      })),
  });
}

async function notifyRequestOwner(bloodRequest, volunteerId, volunteerResponse) {
  return notifyAfterAction(() => createUserNotifications({
    recipientIds: [bloodRequest.requester],
    actorId: volunteerId,
    type: "volunteer_response",
    title: "A volunteer offered coordination help",
    message: "A volunteer offered non-clinical coordination support for your blood request.",
    resourceType: "blood_request",
    resourceId: bloodRequest._id,
    eventKey: `volunteer-response:${volunteerResponse._id}:${volunteerResponse.updatedAt.getTime()}`,
  }));
}

async function createVolunteerResponse(request, response) {
  const bloodRequest = await BloodRequest.findById(request.params.id);
  if (!bloodRequest) {
    throw new AppError(404, "Blood request not found");
  }
  if (!["open", "in_progress"].includes(bloodRequest.status)) {
    throw new AppError(409, "This blood request is no longer accepting volunteer offers");
  }
  const sharePhone = request.body.sharePhone === true;
  if (sharePhone && !request.user.phone) {
    throw new AppError(400, "Add a phone number to your profile before choosing to share it");
  }

  const existingResponse = await VolunteerResponse.findOne({
    request: bloodRequest._id,
    volunteer: request.user._id,
  });
  if (existingResponse) {
    if (existingResponse.status === "interested") {
      throw new AppError(409, "You have already offered to help with this request");
    }
    existingResponse.status = "interested";
    existingResponse.sharePhone = sharePhone;
    await existingResponse.save();
    const notificationWarning = await notifyRequestOwner(
      bloodRequest,
      request.user._id,
      existingResponse,
    );
    return response.json({
      response: { id: existingResponse._id, status: existingResponse.status },
      ...(notificationWarning ? { notificationWarning } : {}),
    });
  }

  const volunteerResponse = await VolunteerResponse.create({
    request: bloodRequest._id,
    volunteer: request.user._id,
    status: "interested",
    sharePhone,
  });
  const notificationWarning = await notifyRequestOwner(
    bloodRequest,
    request.user._id,
    volunteerResponse,
  );
  return response.status(201).json({
    response: { id: volunteerResponse._id, status: volunteerResponse.status },
    ...(notificationWarning ? { notificationWarning } : {}),
  });
}

async function withdrawVolunteerResponse(request, response) {
  const volunteerResponse = await VolunteerResponse.findOne({
    request: request.params.id,
    volunteer: request.user._id,
  });
  if (!volunteerResponse) {
    throw new AppError(404, "Your volunteer offer was not found");
  }
  if (volunteerResponse.status !== "withdrawn") {
    volunteerResponse.status = "withdrawn";
    volunteerResponse.sharePhone = false;
    await volunteerResponse.save();
  }
  return response.status(204).end();
}

async function updateVolunteerContactShare(request, response) {
  const sharePhone = request.body.sharePhone;
  if (sharePhone && !request.user.phone) {
    throw new AppError(400, "Add a phone number to your profile before choosing to share it");
  }

  const volunteerResponse = await VolunteerResponse.findOne({
    request: request.params.id,
    volunteer: request.user._id,
    status: "interested",
  });
  if (!volunteerResponse) {
    throw new AppError(404, "Your active volunteer offer was not found");
  }
  volunteerResponse.sharePhone = sharePhone;
  await volunteerResponse.save();
  return response.json({
    response: {
      id: volunteerResponse._id,
      status: volunteerResponse.status,
      sharePhone: volunteerResponse.sharePhone,
    },
  });
}

async function getRequestVolunteerResponses(requestId) {
  const responses = await VolunteerResponse.find({ request: requestId, status: "interested" })
    .populate("volunteer", "fullName phone isDemo")
    .lean();

  return responses
    .filter((item) => item.volunteer)
    .map((item) => ({
      id: item._id,
      volunteerName: item.volunteer.fullName,
      phone: item.sharePhone ? item.volunteer.phone || null : null,
      status: item.status,
      respondedAt: item.updatedAt,
      isDemo: Boolean(item.isDemo || item.volunteer.isDemo),
    }));
}

module.exports = {
  createVolunteerResponse,
  getMyVolunteerResponses,
  getRequestVolunteerResponses,
  updateVolunteerContactShare,
  withdrawVolunteerResponse,
};
