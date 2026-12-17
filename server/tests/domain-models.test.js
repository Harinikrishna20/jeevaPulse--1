const assert = require("node:assert/strict");
const test = require("node:test");
const { BloodRequest } = require("../models/BloodRequest");
const { DonationRecord } = require("../models/DonationRecord");
const { DonorProfile } = require("../models/DonorProfile");
const { InventoryTransfer } = require("../models/InventoryTransfer");
const { VolunteerResponse } = require("../models/VolunteerResponse");

test("blood request model rejects non-integer or non-positive quantities", async () => {
  for (const quantity of [0, 1.5]) {
    const request = new BloodRequest({
      requester: "507f1f77bcf86cd799439011",
      createdByRole: "requester",
      bloodGroup: "A+",
      component: "whole_blood",
      quantity,
      city: "Mysuru",
    });
    await assert.rejects(request.validate(), (error) => Boolean(error.errors.quantity));
  }
});

test("priority escalation history requires a reason", async () => {
  const request = new BloodRequest({
    requester: "507f1f77bcf86cd799439011",
    createdByRole: "requester",
    bloodGroup: "A+",
    component: "whole_blood",
    quantity: 2,
    city: "Mysuru",
    priorityHistory: [{
      toPriority: "urgent",
      actor: "507f1f77bcf86cd799439011",
      reason: "Too short",
    }],
  });

  await assert.rejects(request.validate(), (error) => Boolean(error.errors["priorityHistory.0.reason"]));
});

test("donor profile defaults to unavailable with contact sharing disabled", () => {
  const profile = new DonorProfile({ user: "507f1f77bcf86cd799439011" });
  assert.equal(profile.availability, "unavailable");
  assert.equal(profile.shareContactOnResponse, false);
});

test("donation records require organization verification before becoming verified", async () => {
  const record = new DonationRecord({
    donor: "507f1f77bcf86cd799439011",
    organization: "507f1f77bcf86cd799439012",
    donationDate: new Date("2026-01-01T00:00:00.000Z"),
  });

  await record.validate();
  assert.equal(record.status, "pending");

  record.status = "verified";
  await assert.rejects(record.validate(), (error) => (
    Boolean(error.errors.reviewedAt) && Boolean(error.errors.reviewedBy)
  ));

  record.reviewedAt = new Date("2026-01-02T00:00:00.000Z");
  record.reviewedBy = "507f1f77bcf86cd799439013";
  await record.validate();
});

test("rejected donation records require a private explanation", async () => {
  const record = new DonationRecord({
    donor: "507f1f77bcf86cd799439011",
    organization: "507f1f77bcf86cd799439012",
    donationDate: new Date("2026-01-01T00:00:00.000Z"),
    status: "rejected",
  });

  await assert.rejects(record.validate(), (error) => Boolean(error.errors.rejectionReason));
  record.rejectionReason = "Unable to match the organization reference";
  await record.validate();
});

test("volunteer responses default to interested and allow withdrawal", async () => {
  const volunteerResponse = new VolunteerResponse({
    request: "507f1f77bcf86cd799439011",
    volunteer: "507f1f77bcf86cd799439012",
  });

  await volunteerResponse.validate();
  assert.equal(volunteerResponse.status, "interested");

  volunteerResponse.status = "withdrawn";
  await volunteerResponse.validate();
  volunteerResponse.status = "verified";
  await assert.rejects(volunteerResponse.validate(), (error) => Boolean(error.errors.status));
});

test("inventory transfer records validate stock snapshots and default to pending", async () => {
  const transfer = new InventoryTransfer({
    sourceOrganization: "507f1f77bcf86cd799439011",
    destinationOrganization: "507f1f77bcf86cd799439012",
    inventoryItem: "507f1f77bcf86cd799439013",
    batchId: "SOURCE-42",
    bloodGroup: "O+",
    component: "whole_blood",
    collectionDate: new Date("2026-01-01T00:00:00.000Z"),
    expiryDate: new Date("2026-02-01T00:00:00.000Z"),
    quantity: 3,
  });

  await transfer.validate();
  assert.equal(transfer.status, "pending");
  assert.equal(transfer.statusHistory.length, 0);
  transfer.status = "returned";
  await transfer.validate();
});

test("inventory transfer quantity must be a positive whole number", async () => {
  const transfer = new InventoryTransfer({
    sourceOrganization: "507f1f77bcf86cd799439011",
    destinationOrganization: "507f1f77bcf86cd799439012",
    inventoryItem: "507f1f77bcf86cd799439013",
    batchId: "SOURCE-42",
    bloodGroup: "O+",
    component: "whole_blood",
    collectionDate: new Date("2026-01-01T00:00:00.000Z"),
    expiryDate: new Date("2026-02-01T00:00:00.000Z"),
    quantity: 1.5,
  });

  await assert.rejects(transfer.validate(), (error) => Boolean(error.errors.quantity));
});
