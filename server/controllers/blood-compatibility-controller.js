const { BloodRequest } = require("../models/BloodRequest");
const { DonorProfile } = require("../models/DonorProfile");
const { DonorResponse } = require("../models/DonorResponse");
const { Notification } = require("../models/Notification");
const { User } = require("../models/User");
const { notifyEmailAfterAction, createUserNotifications } = require("../services/notification-service");
const { buildCompatibleDonorPipeline } = require("../services/blood-compatibility-service");
const { getCompatibilityExplanation, getCompatibleDonorGroups } = require("../utils/blood-compatibility");
const { requestIsOwnedBy } = require("../utils/request-access");
const AppError = require("../utils/app-error");

function requireRequestOwner(user, bloodRequest) {
  if (!requestIsOwnedBy(user, bloodRequest)) {
    throw new AppError(404, "Blood request not found");
  }
}

async function getCompatibilityResults(request, response) {
  const bloodRequest = await BloodRequest.findById(request.params.id)
    .select("requester bloodGroup component city status hospitalVerificationStatus workflowStatus");
  if (!bloodRequest) {
    throw new AppError(404, "Blood request not found");
  }
  requireRequestOwner(request.user, bloodRequest);

  if (bloodRequest.component !== "packed_red_blood_cells") {
    return response.json({
      requestedBloodGroup: bloodRequest.bloodGroup,
      location: bloodRequest.city,
      compatibilityAvailable: false,
      compatibleBloodGroups: [],
      matchingDonorCount: 0,
      displayedDonorCount: 0,
      donors: [],
      canContactDonors: false,
      safetyNotice: "This rule-based aid applies only to preliminary packed red blood cell group matching. This request is for another component and requires component-specific review by the hospital blood bank.",
    });
  }

  if (
    bloodRequest.hospitalVerificationStatus !== "verified"
    || !["verified", "donor_response_received", "blood_arranged"].includes(bloodRequest.workflowStatus)
    || !["open", "in_progress"].includes(bloodRequest.status)
  ) {
    return response.json({
      requestedBloodGroup: bloodRequest.bloodGroup,
      location: bloodRequest.city,
      compatibilityAvailable: true,
      compatibleBloodGroups: [],
      matchingDonorCount: 0,
      displayedDonorCount: 0,
      donors: [],
      canContactDonors: false,
      safetyNotice: "Donor search is available only for active requests after hospital verification.",
    });
  }

  const compatibleGroups = getCompatibleDonorGroups(bloodRequest.bloodGroup);
  const [results] = await DonorProfile.aggregate(buildCompatibleDonorPipeline({
    recipientBloodGroup: bloodRequest.bloodGroup,
    compatibleGroups,
    city: bloodRequest.city,
    requesterId: request.user._id,
    userCollection: User.collection.name,
  }));
  const donors = results?.items || [];
  const contactedDonors = donors.length > 0
    ? await Notification.find({
      recipient: { $in: donors.map((donor) => donor.id) },
      type: "donor_match_request",
      resourceType: "blood_request",
      resourceId: bloodRequest._id,
    }).select("recipient").lean()
    : [];
  const contactedIds = new Set(contactedDonors.map((item) => item.recipient.toString()));

  return response.json({
    requestedBloodGroup: bloodRequest.bloodGroup,
    location: bloodRequest.city,
    compatibilityAvailable: true,
    compatibleBloodGroups: compatibleGroups.map((bloodGroup) => ({
      bloodGroup,
      explanation: getCompatibilityExplanation(bloodRequest.bloodGroup, bloodGroup),
    })),
    matchingDonorCount: results?.total?.[0]?.count || 0,
    displayedDonorCount: donors.length,
    donors: donors.map((donor) => ({
      id: donor.id,
      name: donor.name,
      bloodGroup: donor.bloodGroup,
      location: donor.location,
      availability: donor.availability,
      exactMatch: donor.exactMatch,
      contactRequested: contactedIds.has(donor.id.toString()),
    })),
    canContactDonors: bloodRequest.hospitalVerificationStatus === "verified"
      && ["verified", "donor_response_received", "blood_arranged"].includes(bloodRequest.workflowStatus)
      && ["open", "in_progress"].includes(bloodRequest.status),
    safetyNotice: "This preliminary rule-based match uses self-reported blood groups and location. A hospital blood bank must confirm compatibility through appropriate testing and crossmatching before transfusion.",
  });
}

async function requestDonorResponse(request, response) {
  const bloodRequest = await BloodRequest.findById(request.params.id)
    .select("requester bloodGroup component city status hospitalVerificationStatus workflowStatus");
  if (!bloodRequest) {
    throw new AppError(404, "Blood request not found");
  }
  requireRequestOwner(request.user, bloodRequest);
  if (bloodRequest.component !== "packed_red_blood_cells") {
    throw new AppError(409, "Donor response requests through compatibility matching are available only for packed red blood cell requests");
  }
  if (
    bloodRequest.hospitalVerificationStatus !== "verified"
    || !["verified", "donor_response_received", "blood_arranged"].includes(bloodRequest.workflowStatus)
    || !["open", "in_progress"].includes(bloodRequest.status)
  ) {
    throw new AppError(409, "Donor response requests are available after hospital verification while the request is active");
  }

  const compatibleGroups = getCompatibleDonorGroups(bloodRequest.bloodGroup);
  const donorProfile = await DonorProfile.findOne({
    user: request.params.donorId,
    availability: "available",
    shareInMatchDirectory: true,
    isDemo: { $ne: true },
  }).select("user");
  if (donorProfile?.user.toString() === request.user._id.toString()) {
    throw new AppError(404, "This donor is no longer available as a match");
  }
  const donor = donorProfile
    ? await User.findOne({
      _id: donorProfile.user,
      role: { $in: ["user", "donor", "requester", "volunteer"] },
      isActive: true,
      isDemo: { $ne: true },
      bloodGroup: { $in: compatibleGroups },
      city: { $regex: `^${escapeRegex(bloodRequest.city)}$`, $options: "i" },
    }).select("_id")
    : null;
  if (!donor) {
    throw new AppError(404, "This donor is no longer available as a match");
  }

  if (await DonorResponse.exists({ request: bloodRequest._id, donor: donor._id, status: "interested" })) {
    throw new AppError(409, "This donor has already responded to the request");
  }

  const notifications = await createUserNotifications({
    recipientIds: [donor._id],
    actorId: request.user._id,
    type: "donor_match_request",
    title: "A blood request may match your profile",
    message: "An active, hospital-verified request in your city may match your self-reported blood group. Review the request and choose whether to respond.",
    resourceType: "blood_request",
    resourceId: bloodRequest._id,
    eventKey: `donor-match-request:${bloodRequest._id}:${donor._id}`,
  });
  const notificationWarning = await notifyEmailAfterAction(notifications);

  return response.status(202).json({
    notificationSent: notifications.length > 0,
    ...(notificationWarning ? { notificationWarning } : {}),
  });
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

module.exports = {
  getCompatibilityResults,
  requestDonorResponse,
};
