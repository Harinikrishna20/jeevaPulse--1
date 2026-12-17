const assert = require("node:assert/strict");
const test = require("node:test");
const { BloodInventory } = require("../models/BloodInventory");
const { BloodRequest } = require("../models/BloodRequest");
const { DonationRecord } = require("../models/DonationRecord");
const { DonorProfile } = require("../models/DonorProfile");
const { DonorResponse } = require("../models/DonorResponse");
const { Notification } = require("../models/Notification");
const { User } = require("../models/User");
const { VolunteerResponse } = require("../models/VolunteerResponse");
const {
  buildDemoRecords,
  demoModels,
  getDemoCounts,
  resetDemoRecords,
  seedDemoRecords,
} = require("../services/demo-data-service");

const now = new Date("2026-12-18T00:00:00.000Z");
const records = buildDemoRecords({
  now,
  passwordHash: "$2b$12$fictional.demo.hash.for.tests.only",
});

test("demo dataset contains unique fictional Indian donors and organizations", () => {
  const donors = records.users.filter((user) => user.role === "donor");
  const organizations = records.users.filter((user) => ["hospital", "blood_bank"].includes(user.role));
  assert.equal(donors.length, 100);
  assert.equal(new Set(donors.map((donor) => donor.email)).size, 100);
  assert.equal(new Set(donors.map((donor) => donor.fullName)).size, 100);
  assert.ok(donors.every((donor) => donor.email.endsWith("@example.com")));
  assert.ok(donors.every((donor) => donor.phone.includes("00000")));
  assert.equal(organizations.length, 20);
  assert.ok(records.users.every((user) => user.isDemo === true));
});

test("generated records are linked, fictional, and dated within the previous seven days", () => {
  const counts = getDemoCounts(records);
  assert.equal(counts.bloodRequests, 42);
  assert.equal(counts.donorResponses, 60);
  assert.equal(counts.volunteerResponses, 30);
  assert.equal(counts.donationRecords, 18);
  assert.equal(counts.notifications, 120);
  assert.equal(counts.bloodInventory, 24);

  const demoUserIds = new Set(records.users.map((user) => user._id.toString()));
  const requestIds = new Set(records.bloodRequests.map((request) => request._id.toString()));
  const inventoryIds = new Set(records.bloodInventory.map((item) => item._id.toString()));
  for (const collection of Object.values(records)) {
    assert.ok(collection.every((record) => record.isDemo === true));
    for (const record of collection) {
      if (record.createdAt) {
        assert.ok(record.createdAt <= now);
        assert.ok(now.getTime() - record.createdAt.getTime() < 7 * 86400000);
      }
    }
  }
  assert.ok(records.donorProfiles.every((profile) => demoUserIds.has(profile.user.toString())));
  assert.ok(records.bloodRequests.every((request) => demoUserIds.has(request.requester.toString())));
  assert.ok(records.donorResponses.every((response) => (
    requestIds.has(response.request.toString()) && demoUserIds.has(response.donor.toString())
  )));
  assert.ok(records.volunteerResponses.every((response) => (
    requestIds.has(response.request.toString()) && demoUserIds.has(response.volunteer.toString())
  )));
  assert.ok(records.donationRecords.every((donation) => (
    demoUserIds.has(donation.donor.toString()) && demoUserIds.has(donation.organization.toString())
  )));
  assert.ok(records.inventoryTransactions.every((transaction) => (
    inventoryIds.has(transaction.inventoryItem.toString())
  )));
});

test("demo records validate against existing JeevaPulse schemas", async () => {
  const models = [
    [User, records.users],
    [DonorProfile, records.donorProfiles],
    [BloodRequest, records.bloodRequests],
    [DonorResponse, records.donorResponses],
    [VolunteerResponse, records.volunteerResponses],
    [DonationRecord, records.donationRecords],
    [BloodInventory, records.bloodInventory],
    [Notification, records.notifications],
  ];
  for (const [Model, documents] of models) {
    for (const document of documents) {
      await new Model(document).validate();
    }
  }
});

test("real account and profile models default to non-demo", async () => {
  const user = new User({
    fullName: "Real Account",
    email: "real.account@example.com",
    passwordHash: "$2b$12$fictional.demo.hash.for.tests.only",
    role: "donor",
  });
  const profile = new DonorProfile({ user: "507f1f77bcf86cd799439011" });
  assert.equal(user.isDemo, false);
  assert.equal(profile.isDemo, false);
});

test("demo seeding uses deterministic IDs and upserts only demo-tagged records", async () => {
  const originals = demoModels.map(([_name, Model]) => ({
    Model,
    findOne: Model.findOne,
    bulkWrite: Model.bulkWrite,
  }));
  const writes = [];
  try {
    for (const [_name, Model] of demoModels) {
      Model.findOne = () => ({
        select() {
          return {
            lean: async () => null,
          };
        },
      });
      Model.bulkWrite = async (operations, options) => {
        writes.push({ Model, operations, options });
        return { upsertedCount: writes.length === 1 ? operations.length : 0 };
      };
    }

    await seedDemoRecords(records);
    await seedDemoRecords(records);
  } finally {
    for (const original of originals) {
      original.Model.findOne = original.findOne;
      original.Model.bulkWrite = original.bulkWrite;
    }
  }

  const nonEmptyModelCount = demoModels.filter(([name]) => records[name].length > 0).length;
  assert.equal(writes.length, nonEmptyModelCount * 2);
  for (const write of writes) {
    assert.ok(write.operations.every((operation) => (
      operation.updateOne.filter.isDemo === true
      && operation.updateOne.update.$setOnInsert.isDemo === true
      && operation.updateOne.upsert === true
    )));
    assert.equal(write.options.ordered, true);
    assert.equal(write.options.timestamps, false);
  }
});

test("demo reset deletes only records with an explicit demo marker", async () => {
  const originals = demoModels.map(([_name, Model]) => ({ Model, deleteMany: Model.deleteMany }));
  const filters = [];
  try {
    for (const [_name, Model] of demoModels) {
      Model.deleteMany = async (filter) => {
        filters.push(filter);
        return { deletedCount: 0 };
      };
    }
    await resetDemoRecords();
  } finally {
    for (const original of originals) {
      original.Model.deleteMany = original.deleteMany;
    }
  }
  assert.equal(filters.length, demoModels.length);
  assert.ok(filters.every((filter) => filter.isDemo === true));
});
