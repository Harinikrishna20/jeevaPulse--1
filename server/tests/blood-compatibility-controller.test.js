const assert = require("node:assert/strict");
const test = require("node:test");
const { getCompatibilityResults, requestDonorResponse } = require("../controllers/blood-compatibility-controller");
const { BloodRequest } = require("../models/BloodRequest");
const { DonorProfile } = require("../models/DonorProfile");
const { Notification } = require("../models/Notification");

const ownerId = "507f1f77bcf86cd799439011";
const requestId = "507f1f77bcf86cd799439012";

function responseStub() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

function mockBloodRequest(t, values) {
  const original = BloodRequest.findById;
  BloodRequest.findById = () => ({
    select: async () => ({ _id: requestId, requester: ownerId, ...values }),
  });
  t.after(() => {
    BloodRequest.findById = original;
  });
}

test("compatibility endpoint returns real match results only to the request owner", async (t) => {
  mockBloodRequest(t, {
    bloodGroup: "A+",
    component: "packed_red_blood_cells",
    city: "Pune",
    status: "open",
    hospitalVerificationStatus: "verified",
    workflowStatus: "verified",
  });
  const originalAggregate = DonorProfile.aggregate;
  const originalFind = Notification.find;
  let pipeline;
  DonorProfile.aggregate = async (value) => {
    pipeline = value;
    return [{
      items: [{
        id: "507f1f77bcf86cd799439013",
        name: "Consenting Donor",
        bloodGroup: "A+",
        location: "Pune",
        availability: "available",
        exactMatch: true,
      }],
      total: [{ count: 1 }],
    }];
  };
  Notification.find = () => ({
    select() {
      return this;
    },
    lean: async () => [],
  });
  t.after(() => {
    DonorProfile.aggregate = originalAggregate;
    Notification.find = originalFind;
  });

  const result = responseStub();
  await getCompatibilityResults({
    params: { id: requestId },
    user: { _id: ownerId, role: "user" },
  }, result);

  assert.equal(result.body.matchingDonorCount, 1);
  assert.equal(result.body.donors[0].name, "Consenting Donor");
  assert.equal(result.body.donors[0].phone, undefined);
  assert.equal(result.body.canContactDonors, true);
  assert.equal(pipeline[3].$match["account.city"].$regex, "^Pune$");
});

test("compatibility endpoint refuses another user's request", async (t) => {
  mockBloodRequest(t, {
    bloodGroup: "O-",
    component: "packed_red_blood_cells",
    city: "Pune",
  });
  const originalAggregate = DonorProfile.aggregate;
  let aggregateCalled = false;
  DonorProfile.aggregate = async () => {
    aggregateCalled = true;
    return [];
  };
  t.after(() => {
    DonorProfile.aggregate = originalAggregate;
  });

  await assert.rejects(
    getCompatibilityResults({
      params: { id: requestId },
      user: { _id: "507f1f77bcf86cd799439099", role: "user" },
    }, responseStub()),
    (error) => error.statusCode === 404,
  );
  assert.equal(aggregateCalled, false);
});

test("donor search does not reveal matches before hospital verification", async (t) => {
  mockBloodRequest(t, {
    bloodGroup: "O-",
    component: "packed_red_blood_cells",
    city: "Pune",
    status: "open",
    hospitalVerificationStatus: "pending",
    workflowStatus: "pending_hospital_verification",
  });
  const originalAggregate = DonorProfile.aggregate;
  let aggregateCalled = false;
  DonorProfile.aggregate = async () => {
    aggregateCalled = true;
    return [];
  };
  t.after(() => {
    DonorProfile.aggregate = originalAggregate;
  });

  const result = responseStub();
  await getCompatibilityResults({
    params: { id: requestId },
    user: { _id: ownerId, role: "user" },
  }, result);

  assert.equal(aggregateCalled, false);
  assert.equal(result.body.matchingDonorCount, 0);
  assert.deepEqual(result.body.donors, []);
  assert.equal(result.body.canContactDonors, false);
  assert.match(result.body.safetyNotice, /after hospital verification/i);
});

test("compatibility contact requests require a hospital-verified active RBC request", async (t) => {
  mockBloodRequest(t, {
    bloodGroup: "O-",
    component: "packed_red_blood_cells",
    city: "Pune",
    status: "open",
    hospitalVerificationStatus: "pending",
    workflowStatus: "pending_hospital_verification",
  });

  await assert.rejects(
    requestDonorResponse({
      params: { id: requestId, donorId: "507f1f77bcf86cd799439013" },
      user: { _id: ownerId, role: "user" },
    }, responseStub()),
    (error) => error.statusCode === 409,
  );
});
