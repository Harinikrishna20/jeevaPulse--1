const { DonorProfile } = require("../models/DonorProfile");
const { DonorResponse } = require("../models/DonorResponse");
const { BloodRequest } = require("../models/BloodRequest");
const { createUserNotifications, notifyAfterAction } = require("../services/notification-service");
const AppError = require("../utils/app-error");

async function findOrCreateProfile(userId) {
  return DonorProfile.findOneAndUpdate(
    { user: userId },
    { $setOnInsert: { user: userId } },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
}

function serializeDonorProfile(user, profile) {
  return {
    user: {
      id: user._id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone || "",
      city: user.city || "",
      bloodGroup: user.bloodGroup || "",
      isDemo: Boolean(user.isDemo),
    },
    profile: {
      availability: profile.availability,
      shareContactOnResponse: profile.shareContactOnResponse,
      lastDonationAt: profile.lastDonationAt || null,
      updatedAt: profile.updatedAt,
    },
  };
}

async function getMyProfile(request, response) {
  const profile = await findOrCreateProfile(request.user._id);
  return response.json(serializeDonorProfile(request.user, profile));
}

async function updateMyProfile(request, response) {
  const updates = {};
  const unset = {};
  for (const field of ["availability", "shareContactOnResponse"]) {
    if (request.body[field] !== undefined) {
      updates[field] = request.body[field];
    }
  }

  if (request.body.lastDonationAt !== undefined) {
    if (request.body.lastDonationAt === "") {
      unset.lastDonationAt = 1;
    } else {
      const lastDonationAt = new Date(request.body.lastDonationAt);
      if (Number.isNaN(lastDonationAt.getTime()) || lastDonationAt > new Date()) {
        throw new AppError(400, "Last donation date must be a valid date in the past");
      }
      updates.lastDonationAt = lastDonationAt;
    }
  }

  if (Object.keys(updates).length === 0 && Object.keys(unset).length === 0) {
    throw new AppError(400, "Provide at least one donor profile field to update");
  }

  const updateDocument = {};
  if (Object.keys(updates).length > 0) {
    updateDocument.$set = updates;
  }
  if (Object.keys(unset).length > 0) {
    updateDocument.$unset = unset;
  }

  const profile = await DonorProfile.findOneAndUpdate(
    { user: request.user._id },
    updateDocument,
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
  return response.json(serializeDonorProfile(request.user, profile));
}

async function getMyResponses(request, response) {
  const responses = await DonorResponse.find({ donor: request.user._id })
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
        respondedAt: item.createdAt,
        request: requestMap.get(item.request.toString()),
      })),
  });
}

async function createResponse(request, response) {
  const bloodRequest = await BloodRequest.findById(request.params.id);
  if (!bloodRequest) {
    throw new AppError(404, "Blood request not found");
  }
  if (!["open", "in_progress"].includes(bloodRequest.status)) {
    throw new AppError(409, "This blood request is no longer accepting responses");
  }

  const profile = await findOrCreateProfile(request.user._id);
  if (profile.availability !== "available") {
    throw new AppError(400, "Set your donor availability to available before responding");
  }

  const existingResponse = await DonorResponse.findOne({
    request: bloodRequest._id,
    donor: request.user._id,
  });
  if (existingResponse) {
    if (existingResponse.status === "interested") {
      throw new AppError(409, "You have already responded to this request");
    }
    existingResponse.status = "interested";
    await existingResponse.save();
    const notificationWarning = await notifyAfterAction(() => createUserNotifications({
      recipientIds: [bloodRequest.requester],
      actorId: request.user._id,
      type: "donor_response",
      title: "A donor responded to your request",
      message: "A donor has expressed interest in your blood request.",
      resourceType: "blood_request",
      resourceId: bloodRequest._id,
      eventKey: `donor-response:${existingResponse._id}:${existingResponse.updatedAt.getTime()}`,
    }));
    return response.json({
      response: { id: existingResponse._id, status: existingResponse.status },
      ...(notificationWarning ? { notificationWarning } : {}),
    });
  }

  const donorResponse = await DonorResponse.create({
    request: bloodRequest._id,
    donor: request.user._id,
    status: "interested",
  });
  const notificationWarning = await notifyAfterAction(() => createUserNotifications({
    recipientIds: [bloodRequest.requester],
    actorId: request.user._id,
    type: "donor_response",
    title: "A donor responded to your request",
    message: "A donor has expressed interest in your blood request.",
    resourceType: "blood_request",
    resourceId: bloodRequest._id,
    eventKey: `donor-response:${donorResponse._id}:${donorResponse.createdAt.getTime()}`,
  }));
  return response.status(201).json({
    response: { id: donorResponse._id, status: donorResponse.status },
    ...(notificationWarning ? { notificationWarning } : {}),
  });
}

async function withdrawResponse(request, response) {
  const donorResponse = await DonorResponse.findOne({
    request: request.params.id,
    donor: request.user._id,
  });
  if (!donorResponse) {
    throw new AppError(404, "Your response was not found");
  }
  if (donorResponse.status !== "withdrawn") {
    donorResponse.status = "withdrawn";
    await donorResponse.save();
  }
  return response.status(204).end();
}

async function getRequestResponses(requestId) {
  const responses = await DonorResponse.find({ request: requestId, status: "interested" })
    .populate("donor", "fullName phone isDemo")
    .lean();
  const donorIds = responses.map((item) => item.donor?._id).filter(Boolean);
  const profiles = await DonorProfile.find({ user: { $in: donorIds } })
    .select("user shareContactOnResponse")
    .lean();
  const profileMap = new Map(profiles.map((profile) => [profile.user.toString(), profile]));

  return responses
    .filter((item) => item.donor)
    .map((item) => ({
      id: item._id,
      donorName: item.donor.fullName,
      status: item.status,
      respondedAt: item.createdAt,
      phone: profileMap.get(item.donor._id.toString())?.shareContactOnResponse
        ? item.donor.phone || null
        : null,
      isDemo: Boolean(item.isDemo || item.donor.isDemo),
    }));
}

module.exports = {
  createResponse,
  findOrCreateProfile,
  getMyProfile,
  getMyResponses,
  getRequestResponses,
  updateMyProfile,
  withdrawResponse,
};
