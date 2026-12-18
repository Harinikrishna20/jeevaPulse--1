const { BloodRequest } = require("../models/BloodRequest");
const { DonationRecord } = require("../models/DonationRecord");
const { DonorProfile } = require("../models/DonorProfile");
const { DonorResponse } = require("../models/DonorResponse");
const { Hospital } = require("../models/Hospital");
const { User } = require("../models/User");

const realRecords = { isDemo: { $ne: true } };
const activeRequestStatuses = ["open", "in_progress"];
const activityLimit = 10;

function donorProfilePipeline(userCollection, availability) {
  return [
    { $match: { ...realRecords, ...(availability ? { availability } : {}) } },
    {
      $lookup: {
        from: userCollection,
        localField: "user",
        foreignField: "_id",
        as: "account",
      },
    },
    { $unwind: "$account" },
    {
      $match: {
        "account.role": { $in: ["user", "donor", "requester", "volunteer"] },
        "account.isActive": true,
        "account.isDemo": { $ne: true },
      },
    },
  ];
}

function availableDonorCountPipeline(userCollection) {
  return [...donorProfilePipeline(userCollection, "available"), { $count: "count" }];
}

function registeredDonorCountPipeline(userCollection) {
  return [...donorProfilePipeline(userCollection), { $count: "count" }];
}

function activityItem(type, occurredAt) {
  const labels = {
    donor_registered: "A donor joined JeevaPulse.",
    request_created: "A blood request was created.",
    donor_responded: "A donor responded to a request.",
    request_fulfilled: "A request was marked fulfilled.",
    donation_confirmed: "A donation record was verified.",
  };
  if (!labels[type] || !occurredAt) {
    return null;
  }
  return { type, label: labels[type], occurredAt };
}

function buildRecentActivity({ donors, requests, responses, fulfilledRequests, donations }) {
  return [
    ...donors.map((item) => activityItem("donor_registered", item.createdAt)),
    ...requests.map((item) => activityItem("request_created", item.createdAt)),
    ...responses.map((item) => activityItem("donor_responded", item.occurredAt)),
    ...fulfilledRequests.map((item) => activityItem("request_fulfilled", item.updatedAt)),
    ...donations.map((item) => activityItem("donation_confirmed", item.reviewedAt)),
  ]
    .filter(Boolean)
    .sort((left, right) => new Date(right.occurredAt) - new Date(left.occurredAt))
    .slice(0, 8);
}

async function getPublicSummary(_request, response) {
  const facilityFilter = {
    ...realRecords,
    verificationStatus: "verified",
    isActive: true,
  };
  const activeRequestFilter = {
    ...realRecords,
    status: { $in: activeRequestStatuses },
  };

  const [
    registeredDonorCounts,
    availableDonorCounts,
    verifiedFacilities,
    activeRequests,
    emergencyRequests,
    fulfilledRequestsCount,
    confirmedDonations,
    donors,
    requests,
    responses,
    fulfilledRequests,
    donations,
  ] = await Promise.all([
    DonorProfile.aggregate(registeredDonorCountPipeline(User.collection.name)),
    DonorProfile.aggregate(availableDonorCountPipeline(User.collection.name)),
    Hospital.countDocuments({ ...facilityFilter, isActive: true }),
    BloodRequest.countDocuments(activeRequestFilter),
    BloodRequest.countDocuments({ ...activeRequestFilter, priority: "emergency" }),
    BloodRequest.countDocuments({ ...realRecords, status: "fulfilled" }),
    DonationRecord.countDocuments({ ...realRecords, status: "verified" }),
    DonorProfile.aggregate([
      ...donorProfilePipeline(User.collection.name),
      { $sort: { createdAt: -1 } },
      { $limit: activityLimit },
      { $project: { _id: 0, createdAt: 1 } },
    ]),
    BloodRequest.find(realRecords).select("createdAt").sort({ createdAt: -1 }).limit(activityLimit).lean(),
    DonorResponse.aggregate([
      { $match: { ...realRecords, status: "interested" } },
      {
        $lookup: {
          from: BloodRequest.collection.name,
          localField: "request",
          foreignField: "_id",
          as: "requestRecord",
        },
      },
      { $unwind: "$requestRecord" },
      { $match: { "requestRecord.isDemo": { $ne: true } } },
      { $sort: { updatedAt: -1 } },
      { $limit: activityLimit },
      { $project: { _id: 0, occurredAt: "$updatedAt" } },
    ]),
    BloodRequest.find({ ...realRecords, status: "fulfilled" })
      .select("updatedAt").sort({ updatedAt: -1 }).limit(activityLimit).lean(),
    DonationRecord.find({ ...realRecords, status: "verified" })
      .select("reviewedAt").sort({ reviewedAt: -1 }).limit(activityLimit).lean(),
  ]);

  return response.json({
    metrics: {
      registeredDonors: registeredDonorCounts[0]?.count || 0,
      availableDonors: availableDonorCounts[0]?.count || 0,
      verifiedFacilities,
      activeRequests,
      emergencyRequests,
      fulfilledRequests: fulfilledRequestsCount,
      confirmedDonations,
    },
    activity: buildRecentActivity({ donors, requests, responses, fulfilledRequests, donations }),
  });
}

module.exports = {
  activityItem,
  availableDonorCountPipeline,
  buildRecentActivity,
  donorProfilePipeline,
  registeredDonorCountPipeline,
  getPublicSummary,
};
