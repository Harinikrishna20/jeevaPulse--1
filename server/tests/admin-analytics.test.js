const assert = require("node:assert/strict");
const test = require("node:test");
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
const {
  buildDailySeries,
  getAdminAnalytics,
  getAnalyticsWindow,
  scopeFilter,
} = require("../services/admin-analytics-service");

test("analytics windows are UTC calendar windows and custom windows are capped", () => {
  const now = new Date("2026-12-18T16:30:00.000Z");
  assert.equal(getAnalyticsWindow({ period: "today" }, now).start.toISOString(), "2026-12-18T00:00:00.000Z");
  assert.equal(getAnalyticsWindow({ period: "7d" }, now).dayCount, 7);
  assert.equal(getAnalyticsWindow({ period: "30d" }, now).dayCount, 30);
  assert.equal(getAnalyticsWindow({
    period: "custom",
    startDate: "2026-12-01",
    endDate: "2026-12-03",
  }, now).dayCount, 3);
  assert.throws(() => getAnalyticsWindow({
    period: "custom",
    startDate: "2026-01-01",
    endDate: "2026-04-01",
  }, now), /cannot exceed 90 days/);
  assert.throws(() => getAnalyticsWindow({
    period: "custom",
    startDate: "2026-02-30",
    endDate: "2026-03-01",
  }, now), /valid startDate and endDate/);
});

test("analytics scopes omit demos, select demos, or leave all records in scope", () => {
  assert.deepEqual(scopeFilter("real", { role: "donor" }), {
    role: "donor",
    isDemo: { $ne: true },
  });
  assert.deepEqual(scopeFilter("demo"), { isDemo: true });
  assert.deepEqual(scopeFilter("all", { role: "donor" }), { role: "donor" });
});

test("daily series fills missing UTC dates with zero-valued buckets", () => {
  const window = getAnalyticsWindow({
    period: "custom",
    startDate: "2026-12-17",
    endDate: "2026-12-19",
  });
  const daily = buildDailySeries(window, {
    donors: [{ date: "2026-12-19", count: 2 }],
    requests: [{ date: "2026-12-17", count: 1 }],
  });

  assert.deepEqual(daily.map((day) => day.date), ["2026-12-17", "2026-12-18", "2026-12-19"]);
  assert.deepEqual(daily.map((day) => day.donors), [0, 0, 2]);
  assert.deepEqual(daily.map((day) => day.requests), [1, 0, 0]);
  assert.equal(daily[1].emergencies, 0);
});

test("analytics aggregation uses bounded date fields without leaking helper keys into Mongo filters", async () => {
  const models = [
    AdminAuditEvent,
    BloodInventory,
    BloodRequest,
    DonationRecord,
    DonorProfile,
    DonorResponse,
    InventoryTransaction,
    Notification,
    User,
    VolunteerResponse,
  ];
  const originals = [];
  const pipelines = [];
  for (const model of models) {
    originals.push({
      model,
      countDocuments: model.countDocuments,
      aggregate: model.aggregate,
      find: model.find,
    });
    model.countDocuments = async () => 0;
    model.aggregate = async (pipeline) => {
      pipelines.push(pipeline);
      return [];
    };
    model.find = () => {
      const recentItems = model === Notification
        ? [{
          _id: "notification-id",
          type: "emergency_attention",
          title: "Private notification title",
          message: "Patient-specific text must not appear in analytics",
          resourceType: "blood_request",
          resourceId: "request-id",
          createdAt: new Date("2026-12-18T12:00:00.000Z"),
        }]
        : model === InventoryTransaction
          ? [{
            _id: "transaction-id",
            type: "received",
            organization: { organizationName: "Example Hospital" },
            inventoryItem: "inventory-id",
            createdAt: new Date("2026-12-18T11:00:00.000Z"),
          }]
          : [];
      const query = {
        select() { return query; },
        populate() { return query; },
        sort() { return query; },
        limit() { return query; },
        lean: async () => recentItems,
      };
      return query;
    };
  }

  let result;
  try {
    result = await getAdminAnalytics({
      period: "today",
      scope: "real",
    }, new Date("2026-12-18T16:30:00.000Z"));
  } finally {
    for (const original of originals) {
      original.model.countDocuments = original.countDocuments;
      original.model.aggregate = original.aggregate;
      original.model.find = original.find;
    }
  }

  const datePipelines = pipelines.filter((pipeline) => {
    const match = pipeline[0].$match;
    return Object.values(match).some((value) => value && value.$gte);
  });
  assert.equal(pipelines.length, 10);
  assert.equal(datePipelines.length, 8);
  for (const pipeline of datePipelines) {
    const match = pipeline[0].$match;
    assert.deepEqual(match.isDemo, { $ne: true });
    assert.equal("rangeStart" in match, false);
    assert.equal("rangeEnd" in match, false);
    const dateRange = Object.values(match).find((value) => value && value.$gte);
    assert.ok(dateRange);
    assert.equal(dateRange.$gte.toISOString(), "2026-12-18T00:00:00.000Z");
    assert.equal(dateRange.$lt.toISOString(), "2026-12-19T00:00:00.000Z");
  }
  assert.equal(result.daily.length, 1);
  assert.equal(result.includesDemoData, false);
  assert.equal(result.metrics.totalDonors, 0);
  const notificationActivity = result.recentActivity.find((item) => item.category === "notification");
  assert.equal(notificationActivity.description, "A platform notification was generated (emergency attention).");
  assert.equal(notificationActivity.description.includes("Patient-specific"), false);
  assert.match(
    result.recentActivity.find((item) => item.category === "inventory_update").description,
    /recorded a received inventory transaction/,
  );
});
