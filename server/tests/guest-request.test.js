const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const test = require("node:test");
const { BloodRequest } = require("../models/BloodRequest");
const { Hospital } = require("../models/Hospital");
const { createGuestBloodRequest } = require("../controllers/blood-request-controller");

test("guest request creation returns a one-time token while storing only its hash", async (t) => {
  const originalCreate = BloodRequest.create;
  const originalHospitalFindOne = Hospital.findOne;
  const originalHospitalCreate = Hospital.create;
  let savedRequest;
  let hospitalLookupCount = 0;
  let hospitalCreateCount = 0;
  const selectedHospital = {
    _id: "507f1f77bcf86cd799439012",
    hospitalName: "City Hospital",
    city: "Mysuru",
    isActive: true,
    verificationStatus: "verified",
  };
  BloodRequest.create = async (data) => {
    savedRequest = data;
    return {
      _id: "guest-request-id",
      ...data,
      isDemo: false,
      createdAt: new Date(0),
      updatedAt: new Date(0),
    };
  };
  Hospital.findOne = async (filter) => {
    hospitalLookupCount += 1;
    assert.deepEqual(filter, {
      _id: selectedHospital._id,
      isActive: true,
      verificationStatus: "verified",
    });
    return selectedHospital;
  };
  Hospital.create = async () => {
    hospitalCreateCount += 1;
  };
  t.after(() => {
    BloodRequest.create = originalCreate;
    Hospital.findOne = originalHospitalFindOne;
    Hospital.create = originalHospitalCreate;
  });

  const response = {
    statusCode: null,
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

  await createGuestBloodRequest({
    body: {
      patientName: "Private Patient",
      contactPhone: "+1 555 010 0100",
      bloodGroup: "O+",
      component: "whole_blood",
      quantity: 2,
      priority: "urgent",
      city: "Mysuru",
      hospitalName: "City Hospital",
      hospitalId: selectedHospital._id,
    },
  }, response);

  assert.equal(response.statusCode, 201);
  assert.match(response.body.trackingToken, /^[a-f0-9]{64}$/);
  assert.equal(savedRequest.guestTrackingTokenHash, crypto
    .createHash("sha256")
    .update(response.body.trackingToken)
    .digest("hex"));
  assert.equal(savedRequest.requester, undefined);
  assert.equal(savedRequest.hospitalId, selectedHospital._id);
  assert.equal(savedRequest.hospitalName, "City Hospital");
  assert.equal(savedRequest.hospitalVerificationStatus, "pending");
  assert.equal(hospitalLookupCount, 1);
  assert.equal(hospitalCreateCount, 0);
  assert.equal(savedRequest.priorityHistory[0].toPriority, "urgent");
  assert.equal(savedRequest.priorityHistory[0].reason, undefined);
  assert.equal(response.body.request.guestPatientName, undefined);
  assert.equal(response.body.request.guestContactPhone, undefined);
  assert.equal(new Date(response.body.trackingExpiresAt).getTime() - Date.now() <= 30 * 24 * 60 * 60 * 1000, true);
});
