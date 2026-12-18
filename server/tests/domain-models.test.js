const assert = require("node:assert/strict");
const test = require("node:test");
const { BloodRequest } = require("../models/BloodRequest");
const { DonationRecord } = require("../models/DonationRecord");
const { DonorProfile } = require("../models/DonorProfile");
const { Hospital } = require("../models/Hospital");
const { HospitalStaff } = require("../models/HospitalStaff");
const { InventoryTransfer } = require("../models/InventoryTransfer");
const { VolunteerResponse } = require("../models/VolunteerResponse");
const { User } = require("../models/User");

test("personal user accounts have no donor/requester registration role requirement", async () => {
  const user = new User({
    fullName: "Jeeva User",
    email: "jeeva-user@example.invalid",
    passwordHash: "hashed-password",
    role: "user",
    dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
  });

  await user.validate();
  assert.equal(user.role, "user");
  assert.ok(User.schema.path("dateOfBirth"));
});

test("hospital verification is independent from user accounts and staff permissions", async () => {
  const hospital = new Hospital({
    hospitalName: "Example Hospital",
    city: "Mysuru",
    verificationStatus: "pending",
  });
  const staff = new HospitalStaff({
    userId: "507f1f77bcf86cd799439011",
    hospitalId: "507f1f77bcf86cd799439012",
  });

  await hospital.validate();
  await staff.validate();
  assert.equal(hospital.verificationStatus, "pending");
  assert.equal(staff.accountStatus, "pending");
  assert.deepEqual(staff.permissions, []);
});

test("blood requests persist their hospital assignment and verification state at the root", async () => {
  const hospitalId = "507f1f77bcf86cd799439012";
  const request = new BloodRequest({
    requester: "507f1f77bcf86cd799439011",
    createdByRole: "user",
    bloodGroup: "A+",
    component: "whole_blood",
    quantity: 1,
    city: "Mysuru",
    hospitalId,
    hospitalName: "Example Hospital",
    hospitalNameSnapshot: "Example Hospital",
    hospitalVerificationStatus: "pending",
    workflowStatus: "pending_hospital_verification",
  });

  await request.validate();
  assert.equal(request.hospitalId.toString(), hospitalId);
  assert.equal(request.hospitalVerificationStatus, "pending");
  assert.equal(request.workflowStatus, "pending_hospital_verification");
});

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

test("guest blood requests can exist without a user owner and carry private tracking credentials", async () => {
  const request = new BloodRequest({
    createdByRole: "requester",
    bloodGroup: "O+",
    component: "whole_blood",
    quantity: 2,
    city: "Mysuru",
    guestPatientName: "Private Patient",
    guestContactPhone: "+1 555 010 0100",
    guestTrackingTokenHash: "hashed-tracking-token",
    guestAccessExpiresAt: new Date(Date.now() + 86400000),
    statusHistory: [{ status: "open" }],
  });

  await request.validate();
  assert.equal(request.requester, undefined);
  assert.equal(BloodRequest.schema.path("guestTrackingTokenHash").options.select, false);
  assert.ok(BloodRequest.schema.indexes().some(([fields, options]) => (
    fields.guestTrackingTokenHash === 1 && options.unique && options.sparse
  )));
});

test("blood requests still require either an account owner or secure guest tracking", async () => {
  const request = new BloodRequest({
    createdByRole: "requester",
    bloodGroup: "O+",
    component: "whole_blood",
    quantity: 1,
    city: "Mysuru",
  });

  await assert.rejects(request.validate(), (error) => (
    Boolean(error.errors.requester) && Boolean(error.errors.guestTrackingTokenHash)
  ));
});

test("priority escalation history does not require a reason", async () => {
  const request = new BloodRequest({
    requester: "507f1f77bcf86cd799439011",
    createdByRole: "requester",
    bloodGroup: "A+",
    component: "whole_blood",
    quantity: 2,
    city: "Mysuru",
    priorityHistory: [{
      fromPriority: "urgent",
      toPriority: "emergency",
      actor: "507f1f77bcf86cd799439011",
    }],
  });

  await request.validate();
  assert.equal(request.priorityHistory[0].reason, undefined);
});

test("priority escalation history validates a provided reason", async () => {
  const request = new BloodRequest({
    requester: "507f1f77bcf86cd799439011",
    createdByRole: "requester",
    bloodGroup: "A+",
    component: "whole_blood",
    quantity: 2,
    city: "Mysuru",
    priorityHistory: [{
      fromPriority: "urgent",
      toPriority: "emergency",
      actor: "507f1f77bcf86cd799439011",
      reason: "Too short",
    }],
  });

  await assert.rejects(request.validate(), (error) => Boolean(error.errors["priorityHistory.0.reason"]));
});

test("initial urgent request history does not require a priority reason", async () => {
  const requesterId = "507f1f77bcf86cd799439011";
  const request = new BloodRequest({
    requester: requesterId,
    createdByRole: "user",
    bloodGroup: "A+",
    component: "whole_blood",
    quantity: 1,
    city: "Mysuru",
    priority: "urgent",
    priorityHistory: [{
      toPriority: "urgent",
      actor: requesterId,
    }],
  });

  await request.validate();
  assert.equal(request.priorityHistory[0].reason, undefined);
});

test("donor profile defaults to unavailable with contact sharing disabled", () => {
  const profile = new DonorProfile({ user: "507f1f77bcf86cd799439011" });
  assert.equal(profile.availability, "unavailable");
  assert.equal(profile.shareContactOnResponse, false);
  assert.equal(profile.shareInMatchDirectory, false);
  assert.ok(DonorProfile.schema.indexes().some(([fields]) => (
    Object.keys(fields).join(",") === "availability,shareInMatchDirectory,isDemo"
  )));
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
