const { AdminAuditEvent } = require("../models/AdminAuditEvent");
const { BloodInventory } = require("../models/BloodInventory");
const { BloodRequest } = require("../models/BloodRequest");
const { DonationRecord } = require("../models/DonationRecord");
const { DonorProfile } = require("../models/DonorProfile");
const { DonorResponse } = require("../models/DonorResponse");
const { InventoryTransaction } = require("../models/InventoryTransaction");
const { Notification } = require("../models/Notification");
const { User } = require("../models/User");
const { VolunteerResponse } = require("../models/VolunteerResponse");
const AppError = require("../utils/app-error");

const DAY_MS = 86400000;
const MAX_ANALYTICS_DAYS = 90;

function utcDayStart(value) {
  const date = new Date(value);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function parseDateOnly(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) {
    return null;
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return date;
}

function getAnalyticsWindow({ period = "7d", startDate, endDate } = {}, now = new Date()) {
  const today = utcDayStart(now);
  let start;
  let endExclusive;
  if (period === "today") {
    start = today;
    endExclusive = new Date(today.getTime() + DAY_MS);
  } else if (period === "7d") {
    start = new Date(today.getTime() - 6 * DAY_MS);
    endExclusive = new Date(today.getTime() + DAY_MS);
  } else if (period === "30d") {
    start = new Date(today.getTime() - 29 * DAY_MS);
    endExclusive = new Date(today.getTime() + DAY_MS);
  } else if (period === "custom") {
    const parsedStart = parseDateOnly(startDate);
    const parsedEnd = parseDateOnly(endDate);
    if (!parsedStart || !parsedEnd || parsedEnd < parsedStart) {
      throw new AppError(400, "Custom analytics requires a valid startDate and endDate in YYYY-MM-DD format.");
    }
    start = parsedStart;
    endExclusive = new Date(parsedEnd.getTime() + DAY_MS);
  } else {
    throw new AppError(400, "Choose a valid analytics period.");
  }

  const dayCount = Math.round((endExclusive.getTime() - start.getTime()) / DAY_MS);
  if (dayCount > MAX_ANALYTICS_DAYS) {
    throw new AppError(400, `Analytics date range cannot exceed ${MAX_ANALYTICS_DAYS} days.`);
  }
  return {
    period,
    start,
    endExclusive,
    end: new Date(endExclusive.getTime() - 1),
    dayCount,
  };
}

function scopeFilter(scope, filter = {}) {
  if (scope === "demo") {
    return { ...filter, isDemo: true };
  }
  if (scope === "real") {
    return { ...filter, isDemo: { $ne: true } };
  }
  return filter;
}

function buildDailySeries(window, series) {
  const days = new Map();
  for (let timestamp = window.start.getTime(); timestamp < window.endExclusive.getTime(); timestamp += DAY_MS) {
    const date = new Date(timestamp).toISOString().slice(0, 10);
    days.set(date, {
      date,
      donors: 0,
      requests: 0,
      emergencies: 0,
      responses: 0,
      donations: 0,
      volunteerActivities: 0,
    });
  }
  for (const [metric, values] of Object.entries(series)) {
    for (const entry of values) {
      if (days.has(entry.date)) {
        days.get(entry.date)[metric] = entry.count;
      }
    }
  }
  return [...days.values()];
}

function dateAggregate(model, match, dateField, start, endExclusive) {
  return model.aggregate([
    { $match: { ...match, [dateField]: { $gte: start, $lt: endExclusive } } },
    {
      $group: {
        _id: {
          $dateToString: {
            format: "%Y-%m-%d",
            date: `$${dateField}`,
            timezone: "UTC",
          },
        },
        count: { $sum: 1 },
      },
    },
    { $project: { _id: 0, date: "$_id", count: 1 } },
    { $sort: { date: 1 } },
  ]);
}

function donorProfileCountPipeline(scope, userCollection, availability) {
  const accountDemoFilter = scope === "demo"
    ? { "account.isDemo": true }
    : scope === "real"
      ? { "account.isDemo": { $ne: true } }
      : {};
  return [
    { $match: scopeFilter(scope, availability ? { availability } : {}) },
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
        ...accountDemoFilter,
        "account.role": { $in: ["user", "donor", "requester", "volunteer"] },
        "account.isActive": true,
      },
    },
    { $count: "count" },
  ];
}

function scopedRangeFilter(scope, start, endExclusive, dateField = "createdAt") {
  return scopeFilter(scope, { [dateField]: { $gte: start, $lt: endExclusive } });
}

function activityItem(category, description, timestamp, resourceType, resourceId, isDemo = false, status = null) {
  return {
    category,
    description,
    timestamp,
    resourceType,
    resourceId,
    isDemo: Boolean(isDemo),
    status,
  };
}

async function getAdminAnalytics({ period = "7d", startDate, endDate, scope = "real" } = {}, now = new Date()) {
  if (!["all", "real", "demo"].includes(scope)) {
    throw new AppError(400, "Choose a valid analytics data scope.");
  }
  const window = getAnalyticsWindow({ period, startDate, endDate }, now);
  const range = { $gte: window.start, $lt: window.endExclusive };
  const activeRequest = { status: { $in: ["open", "in_progress"] } };
  const dateFilter = (dateField) => scopedRangeFilter(scope, window.start, window.endExclusive, dateField);
  const requestDateFilter = { ...dateFilter("createdAt") };
  const emergencyDateFilter = { ...requestDateFilter, priority: "emergency" };
  const donorDateFilter = dateFilter("createdAt");
  const donationDateFilter = { ...dateFilter("donationDate"), status: "verified" };

  const [
    totalDonors,
    activeDonors,
    availableDonors,
    totalRequests,
    pendingRequests,
    emergencyRequests,
    inProgressRequests,
    fulfilledRequests,
    donorResponses,
    completedDonations,
    registeredHospitals,
    registeredBloodBanks,
    activeVolunteers,
    inventoryBatches,
    inRangeDonors,
    inRangeRequests,
    inRangeEmergencies,
    inRangeResponses,
    inRangeDonations,
    inRangeVolunteers,
    donorByDay,
    requestByDay,
    emergencyByDay,
    responseByDay,
    donationByDay,
    volunteerByDay,
    bloodGroupDemand,
    hospitalActivity,
    recentUsers,
    recentRequests,
    recentDonorResponses,
    recentVolunteerResponses,
    recentDonations,
    recentInventory,
    recentNotifications,
    recentAudit,
  ] = await Promise.all([
    DonorProfile.countDocuments(scopeFilter(scope)),
    DonorProfile.aggregate(donorProfileCountPipeline(scope, User.collection.name)),
    DonorProfile.aggregate(donorProfileCountPipeline(scope, User.collection.name, "available")),
    BloodRequest.countDocuments(scopeFilter(scope)),
    BloodRequest.countDocuments(scopeFilter(scope, activeRequest)),
    BloodRequest.countDocuments(scopeFilter(scope, { ...activeRequest, priority: "emergency" })),
    BloodRequest.countDocuments(scopeFilter(scope, { status: "in_progress" })),
    BloodRequest.countDocuments(scopeFilter(scope, { status: "fulfilled" })),
    DonorResponse.countDocuments(scopeFilter(scope)),
    DonationRecord.countDocuments(scopeFilter(scope, { status: "verified", donationDate: range })),
    User.countDocuments(scopeFilter(scope, { role: "hospital", isActive: true })),
    User.countDocuments(scopeFilter(scope, { role: "blood_bank", isActive: true })),
    User.countDocuments(scopeFilter(scope, { role: "volunteer", isActive: true })),
    BloodInventory.countDocuments(scopeFilter(scope)),
    DonorProfile.countDocuments(donorDateFilter),
    BloodRequest.countDocuments(requestDateFilter),
    BloodRequest.countDocuments(emergencyDateFilter),
    DonorResponse.countDocuments(dateFilter("createdAt")),
    DonationRecord.countDocuments(donationDateFilter),
    VolunteerResponse.countDocuments(dateFilter("createdAt")),
    dateAggregate(DonorProfile, dateFilter("createdAt"), "createdAt", window.start, window.endExclusive),
    dateAggregate(BloodRequest, scopeFilter(scope), "createdAt", window.start, window.endExclusive),
    dateAggregate(BloodRequest, scopeFilter(scope, { priority: "emergency" }), "createdAt", window.start, window.endExclusive),
    dateAggregate(DonorResponse, scopeFilter(scope), "createdAt", window.start, window.endExclusive),
    dateAggregate(DonationRecord, scopeFilter(scope, { status: "verified" }), "donationDate", window.start, window.endExclusive),
    dateAggregate(VolunteerResponse, scopeFilter(scope), "createdAt", window.start, window.endExclusive),
    BloodRequest.aggregate([
      { $match: requestDateFilter },
      {
        $group: {
          _id: "$bloodGroup",
          requestCount: { $sum: 1 },
          requestedUnits: { $sum: "$quantity" },
        },
      },
      { $project: { _id: 0, bloodGroup: "$_id", requestCount: 1, requestedUnits: 1 } },
      { $sort: { requestedUnits: -1, bloodGroup: 1 } },
    ]),
    BloodRequest.aggregate([
      { $match: requestDateFilter },
      {
        $group: {
          _id: { $ifNull: ["$hospitalName", "Unspecified organization"] },
          requestCount: { $sum: 1 },
          emergencyCount: { $sum: { $cond: [{ $eq: ["$priority", "emergency"] }, 1, 0] } },
          requestedUnits: { $sum: "$quantity" },
        },
      },
      { $project: { _id: 0, organizationName: "$_id", requestCount: 1, emergencyCount: 1, requestedUnits: 1 } },
      { $sort: { requestCount: -1, organizationName: 1 } },
      { $limit: 8 },
    ]),
    User.find({ ...donorDateFilter })
      .select("fullName isDemo createdAt")
      .sort({ createdAt: -1 })
      .limit(10)
      .lean(),
    BloodRequest.find({ ...requestDateFilter })
      .select("hospitalName bloodGroup component quantity priority status isDemo createdAt updatedAt")
      .sort({ createdAt: -1 })
      .limit(10)
      .lean(),
    DonorResponse.find({ ...dateFilter("createdAt") })
      .populate("donor", "fullName isDemo")
      .populate("request", "bloodGroup isDemo")
      .sort({ createdAt: -1 })
      .limit(10)
      .lean(),
    VolunteerResponse.find({ ...dateFilter("createdAt") })
      .populate("volunteer", "fullName isDemo")
      .sort({ createdAt: -1 })
      .limit(10)
      .lean(),
    DonationRecord.find({ ...donationDateFilter })
      .populate("donor", "fullName isDemo")
      .populate("organization", "organizationName isDemo")
      .sort({ donationDate: -1 })
      .limit(10)
      .lean(),
    InventoryTransaction.find({ ...dateFilter("createdAt") })
      .populate("organization", "organizationName isDemo")
      .sort({ createdAt: -1 })
      .limit(10)
      .lean(),
    Notification.find({ ...dateFilter("createdAt") })
      .select("title type isDemo createdAt resourceType resourceId")
      .sort({ createdAt: -1 })
      .limit(10)
      .lean(),
    AdminAuditEvent.find({ ...dateFilter("createdAt") })
      .populate("actor", "fullName isDemo")
      .sort({ createdAt: -1 })
      .limit(10)
      .lean(),
  ]);

  const daily = buildDailySeries(window, {
    donors: donorByDay,
    requests: requestByDay,
    emergencies: emergencyByDay,
    responses: responseByDay,
    donations: donationByDay,
    volunteerActivities: volunteerByDay,
  });
  const activity = [
    ...recentUsers.map((user) => activityItem(
      "donor_registration",
      `${user.fullName} registered as a donor`,
      user.createdAt,
      "user",
      user._id,
      user.isDemo,
      "registered",
    )),
    ...recentRequests.map((item) => activityItem(
      item.priority === "emergency" ? "emergency_request" : "blood_request",
      `${item.hospitalName || "An organization"} created a ${item.priority} ${item.bloodGroup} blood request`,
      item.createdAt,
      "blood_request",
      item._id,
      item.isDemo,
      item.status,
    )),
    ...recentDonorResponses.filter((item) => item.donor && item.request).map((item) => activityItem(
      "donor_response",
      `${item.donor.fullName} responded to a ${item.request.bloodGroup} request`,
      item.createdAt,
      "blood_request",
      item.request._id,
      item.isDemo || item.donor.isDemo || item.request.isDemo,
      item.status,
    )),
    ...recentVolunteerResponses.filter((item) => item.volunteer).map((item) => activityItem(
      "volunteer_activity",
      `${item.volunteer.fullName} offered coordination support`,
      item.createdAt,
      "volunteer_response",
      item._id,
      item.isDemo || item.volunteer.isDemo,
      item.status,
    )),
    ...recentDonations.filter((item) => item.donor).map((item) => activityItem(
      "donation_record",
      `${item.donor.fullName} has a recorded donation at ${item.organization?.organizationName || "an organization"}`,
      item.donationDate,
      "donation_record",
      item._id,
      item.isDemo || item.donor.isDemo || item.organization?.isDemo,
      item.status,
    )),
    ...recentInventory.map((item) => activityItem(
      "inventory_update",
      `${item.organization?.organizationName || "An organization"} recorded a ${item.type} inventory transaction`,
      item.createdAt,
      "inventory",
      item.inventoryItem,
      item.isDemo || item.organization?.isDemo,
      item.type,
    )),
    ...recentNotifications.map((item) => activityItem(
      "notification",
      `A platform notification was generated (${item.type.replaceAll("_", " ")}).`,
      item.createdAt,
      item.resourceType,
      item.resourceId,
      item.isDemo,
      item.type,
    )),
    ...recentAudit.map((item) => activityItem(
      "administrator_action",
      `${item.actor?.fullName ? `${item.actor.fullName} changed` : "Administrative action changed"} ${item.resourceType} ${item.fromValue || "created"} → ${item.toValue}`,
      item.createdAt,
      item.resourceType,
      item.resourceId,
      item.isDemo || item.actor?.isDemo,
      item.action,
    )),
  ].sort((left, right) => new Date(right.timestamp) - new Date(left.timestamp)).slice(0, 30);

  return {
    generatedAt: now.toISOString(),
    period: window.period,
    scope,
    range: {
      start: window.start.toISOString(),
      end: window.end.toISOString(),
      days: window.dayCount,
    },
    includesDemoData: scope !== "real",
    metrics: {
      totalDonors,
      activeDonors: activeDonors[0]?.count || 0,
      availableDonors: availableDonors[0]?.count || 0,
      totalRequests,
      pendingRequests,
      emergencyRequests,
      donorResponses,
      inProgressRequests,
      fulfilledRequests,
      completedDonations,
      registeredHospitals,
      registeredBloodBanks,
      activeVolunteers,
      inventoryBatches,
    },
    rangeMetrics: {
      newDonors: inRangeDonors,
      requests: inRangeRequests,
      emergencyRequests: inRangeEmergencies,
      donorResponses: inRangeResponses,
      completedDonations: inRangeDonations,
      volunteerActivities: inRangeVolunteers,
    },
    daily,
    bloodGroupDemand,
    hospitalActivity,
    recentActivity: activity,
  };
}

module.exports = {
  buildDailySeries,
  donorProfileCountPipeline,
  getAdminAnalytics,
  getAnalyticsWindow,
  parseDateOnly,
  scopeFilter,
};
