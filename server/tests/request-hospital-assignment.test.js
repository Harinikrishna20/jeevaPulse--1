const assert = require("node:assert/strict");
const test = require("node:test");
const { AdminAuditEvent } = require("../models/AdminAuditEvent");
const { BloodRequest } = require("../models/BloodRequest");
const { Hospital } = require("../models/Hospital");
const { assignAdminBloodRequestHospital } = require("../controllers/hospital-staff-controller");
const { createBloodRequest } = require("../controllers/blood-request-controller");

const userId = "507f1f77bcf86cd799439011";
const hospitalId = "507f1f77bcf86cd799439012";
const requestId = "507f1f77bcf86cd799439013";
const adminId = "507f1f77bcf86cd799439014";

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

function requestBody(extra = {}) {
  return {
    bloodGroup: "A+",
    component: "whole_blood",
    quantity: 1,
    priority: "standard",
    city: "Bengaluru",
    hospitalName: "Apollo",
    patientName: "Test Patient",
    contactPhone: "+1 555 010 0100",
    ...extra,
  };
}

test("request creation persists only a selected active hospital ID", async (t) => {
  const originals = {
    hospitalFindOne: Hospital.findOne,
    hospitalCreate: Hospital.create,
    bloodRequestCreate: BloodRequest.create,
  };
  const selectedHospital = {
    _id: hospitalId,
    hospitalName: "Apollo Hospital",
    city: "Bengaluru",
    isActive: true,
    verificationStatus: "verified",
  };
  let hospitalFilter;
  let createdRequest;
  Hospital.findOne = async (filter) => {
    hospitalFilter = filter;
    return selectedHospital;
  };
  Hospital.create = async () => {
    throw new Error("A selected hospital must not be recreated");
  };
  BloodRequest.create = async (record) => {
    createdRequest = record;
    return { _id: requestId, ...record };
  };
  t.after(() => {
    Hospital.findOne = originals.hospitalFindOne;
    Hospital.create = originals.hospitalCreate;
    BloodRequest.create = originals.bloodRequestCreate;
  });

  const response = responseStub();
  await createBloodRequest({
    user: { _id: userId, role: "user" },
    body: requestBody({ hospitalId }),
  }, response);

  assert.deepEqual(hospitalFilter, {
    _id: hospitalId,
    isActive: true,
    verificationStatus: "verified",
  });
  assert.equal(createdRequest.hospitalId, hospitalId);
  assert.equal(createdRequest.hospitalName, "Apollo Hospital");
  assert.equal(createdRequest.hospitalNameSnapshot, "Apollo Hospital");
  assert.equal(createdRequest.city, "Bengaluru");
  assert.equal(response.statusCode, 201);
});

test("request creation rejects a selected hospital that is missing or inactive", async (t) => {
  const originalFindOne = Hospital.findOne;
  const originalCreate = BloodRequest.create;
  let createdRequest = false;
  Hospital.findOne = async () => null;
  BloodRequest.create = async () => {
    createdRequest = true;
  };
  t.after(() => {
    Hospital.findOne = originalFindOne;
    BloodRequest.create = originalCreate;
  });

  await assert.rejects(
    createBloodRequest({
      user: { _id: userId, role: "user" },
      body: requestBody({ hospitalId }),
    }, responseStub()),
    (error) => error.statusCode === 400,
  );
  assert.equal(createdRequest, false);
});

test("typed hospital text without a selected hospital ID is rejected", async (t) => {
  const originals = {
    hospitalFindOne: Hospital.findOne,
    hospitalCreate: Hospital.create,
    bloodRequestCreate: BloodRequest.create,
  };
  let hospitalLookupCount = 0;
  let createdRequest = false;
  Hospital.findOne = async () => {
    hospitalLookupCount += 1;
    return null;
  };
  Hospital.create = async () => {
    throw new Error("Text-only hospital names must not create assignments");
  };
  BloodRequest.create = async (record) => {
    createdRequest = record;
    return { _id: requestId, ...record };
  };
  t.after(() => {
    Hospital.findOne = originals.hospitalFindOne;
    Hospital.create = originals.hospitalCreate;
    BloodRequest.create = originals.bloodRequestCreate;
  });

  await assert.rejects(createBloodRequest({
    user: { _id: userId, role: "user" },
    body: requestBody(),
  }, responseStub()), (error) => error.statusCode === 400);

  assert.equal(hospitalLookupCount, 0);
  assert.equal(createdRequest, false);
});

test("unlisted hospital details do not create an unassigned blood request", async (t) => {
  const originals = {
    hospitalFindOne: Hospital.findOne,
    hospitalCreate: Hospital.create,
    bloodRequestCreate: BloodRequest.create,
  };
  let submittedHospital = false;
  let createdRequest = false;
  Hospital.findOne = async () => null;
  Hospital.create = async (record) => {
    submittedHospital = record;
    return { _id: hospitalId, ...record };
  };
  BloodRequest.create = async (record) => {
    createdRequest = record;
    return { _id: requestId, ...record };
  };
  t.after(() => {
    Hospital.findOne = originals.hospitalFindOne;
    Hospital.create = originals.hospitalCreate;
    BloodRequest.create = originals.bloodRequestCreate;
  });

  await assert.rejects(createBloodRequest({
    user: { _id: userId, role: "user" },
    body: requestBody({
      hospitalAddress: "10 Test Street",
      hospitalCity: "Bengaluru",
      hospitalContactNumber: "+1 555 010 0100",
    }),
  }, responseStub()), (error) => error.statusCode === 400);

  assert.equal(submittedHospital, false);
  assert.equal(createdRequest, false);
});

test("admin links an unassigned request only to an active verified hospital", async (t) => {
  const originals = {
    bloodRequestFindById: BloodRequest.findById,
    bloodRequestFindOneAndUpdate: BloodRequest.findOneAndUpdate,
    hospitalFindOne: Hospital.findOne,
    auditCreate: AdminAuditEvent.create,
  };
  const current = {
    _id: requestId,
    hospitalName: "Apollo",
    city: "Bengaluru",
    status: "open",
  };
  const hospital = { _id: hospitalId, hospitalName: "Apollo Hospital" };
  let assignmentFilter;
  let assignmentUpdate;
  let hospitalFilter;
  let auditEvent;
  const updated = {
    ...current,
    hospitalId,
    hospitalName: hospital.hospitalName,
    hospitalNameSnapshot: hospital.hospitalName,
    hospitalVerificationStatus: "pending",
    workflowStatus: "pending_hospital_verification",
  };
  BloodRequest.findById = () => ({
    select: async () => current,
  });
  Hospital.findOne = (filter) => {
    hospitalFilter = filter;
    return { select: async () => hospital };
  };
  BloodRequest.findOneAndUpdate = async (filter, update) => {
    assignmentFilter = filter;
    assignmentUpdate = update;
    return updated;
  };
  AdminAuditEvent.create = async (event) => {
    auditEvent = event;
    return [event];
  };
  t.after(() => {
    BloodRequest.findById = originals.bloodRequestFindById;
    BloodRequest.findOneAndUpdate = originals.bloodRequestFindOneAndUpdate;
    Hospital.findOne = originals.hospitalFindOne;
    AdminAuditEvent.create = originals.auditCreate;
  });

  const response = responseStub();
  await assignAdminBloodRequestHospital({
    params: { id: requestId },
    body: { hospitalId },
    user: { _id: adminId },
  }, response);

  assert.deepEqual(hospitalFilter, {
    _id: hospitalId,
    isActive: true,
    verificationStatus: "verified",
  });
  assert.deepEqual(assignmentFilter, {
    _id: requestId,
    hospitalId: { $in: [null] },
    status: { $in: ["open", "in_progress"] },
  });
  assert.equal(assignmentUpdate.$set.hospitalId, hospitalId);
  assert.equal(assignmentUpdate.$set.hospitalVerificationStatus, "pending");
  assert.equal(response.body.request.hospitalName, "Apollo Hospital");
  assert.equal(auditEvent.action, "request_hospital_assignment");
});

test("admin cannot link a request to an inactive or unverified hospital", async (t) => {
  const originals = {
    bloodRequestFindById: BloodRequest.findById,
    bloodRequestFindOneAndUpdate: BloodRequest.findOneAndUpdate,
    hospitalFindOne: Hospital.findOne,
  };
  let updateCalled = false;
  BloodRequest.findById = () => ({
    select: async () => ({
      _id: requestId,
      hospitalName: "Apollo",
      status: "open",
    }),
  });
  Hospital.findOne = () => ({ select: async () => null });
  BloodRequest.findOneAndUpdate = async () => {
    updateCalled = true;
  };
  t.after(() => {
    BloodRequest.findById = originals.bloodRequestFindById;
    BloodRequest.findOneAndUpdate = originals.bloodRequestFindOneAndUpdate;
    Hospital.findOne = originals.hospitalFindOne;
  });

  await assert.rejects(
    assignAdminBloodRequestHospital({
      params: { id: requestId },
      body: { hospitalId },
      user: { _id: adminId },
    }, responseStub()),
    (error) => error.statusCode === 404,
  );
  assert.equal(updateCalled, false);
});

test("admin cannot overwrite an existing hospital assignment", async (t) => {
  const originalFindById = BloodRequest.findById;
  const originalHospitalFindOne = Hospital.findOne;
  let hospitalLookupCount = 0;
  BloodRequest.findById = () => ({
    select: async () => ({ _id: requestId, hospitalId, hospitalName: "Apollo", status: "open" }),
  });
  Hospital.findOne = () => {
    hospitalLookupCount += 1;
    return { select: async () => ({ _id: hospitalId, hospitalName: "Apollo Hospital" }) };
  };
  t.after(() => {
    BloodRequest.findById = originalFindById;
    Hospital.findOne = originalHospitalFindOne;
  });

  await assert.rejects(
    assignAdminBloodRequestHospital({
      params: { id: requestId },
      body: { hospitalId },
      user: { _id: adminId },
    }, responseStub()),
    (error) => error.statusCode === 409,
  );
  assert.equal(hospitalLookupCount, 0);
});
