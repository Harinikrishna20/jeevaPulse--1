const assert = require("node:assert/strict");
const test = require("node:test");
const {
  buildBloodRequestFilter,
  publicRequestRecord,
} = require("../controllers/blood-request-controller");
const {
  canEscalateRequestPriority,
  canUpdateRequestStatus,
  canViewRequest,
  requestIsOwnedBy,
} = require("../utils/request-access");

const requesterId = "507f1f77bcf86cd799439011";
const hospitalId = "507f1f77bcf86cd799439012";
const donorId = "507f1f77bcf86cd799439013";

test("request owners can cancel active requests but cannot mark them fulfilled", () => {
  const requester = { _id: requesterId, role: "requester" };
  const request = { requester: requesterId, createdByRole: "requester", status: "open" };

  assert.equal(canUpdateRequestStatus(requester, request, "cancelled"), true);
  assert.equal(canUpdateRequestStatus(requester, request, "fulfilled"), false);
  assert.equal(canUpdateRequestStatus(requester, { ...request, status: "fulfilled" }, "cancelled"), false);
});

test("guest requests are never treated as owned by an authenticated user", () => {
  assert.equal(requestIsOwnedBy({ _id: requesterId }, { requester: null }), false);
  assert.equal(requestIsOwnedBy({ _id: requesterId }, {}), false);
});

test("only the creating hospital or an administrator can progress or fulfill a request", () => {
  const hospital = { _id: hospitalId, role: "hospital" };
  const hospitalRequest = { requester: hospitalId, createdByRole: "hospital", status: "open" };
  const requesterRequest = { requester: hospitalId, createdByRole: "requester", status: "open" };

  assert.equal(canUpdateRequestStatus(hospital, hospitalRequest, "in_progress"), true);
  assert.equal(canUpdateRequestStatus(hospital, hospitalRequest, "fulfilled"), true);
  assert.equal(canUpdateRequestStatus(hospital, requesterRequest, "fulfilled"), false);
  assert.equal(canUpdateRequestStatus({ _id: donorId, role: "donor" }, hospitalRequest, "cancelled"), false);
  assert.equal(canUpdateRequestStatus({ _id: donorId, role: "admin" }, requesterRequest, "fulfilled"), true);
});

test("only request owners or administrators can escalate active requests", () => {
  const request = { requester: requesterId, status: "open" };
  const requester = { _id: requesterId, role: "requester" };

  assert.equal(canEscalateRequestPriority(requester, request), true);
  assert.equal(canEscalateRequestPriority({ _id: requesterId, role: "hospital" }, request), true);
  assert.equal(canEscalateRequestPriority({ _id: hospitalId, role: "hospital" }, request), false);
  assert.equal(canEscalateRequestPriority({ _id: donorId, role: "donor" }, request), false);
  assert.equal(canEscalateRequestPriority({ _id: donorId, role: "admin" }, request), true);
  assert.equal(canEscalateRequestPriority(requester, { ...request, status: "fulfilled" }), false);
});

test("donors see active requests and only their own response history after closure", () => {
  const donor = { _id: donorId, role: "donor" };
  const request = {
    requester: requesterId,
    status: "open",
    hospitalVerificationStatus: "verified",
    workflowStatus: "verified",
  };

  assert.equal(canViewRequest(donor, request, false), true);
  assert.equal(canViewRequest(donor, { ...request, status: "fulfilled" }, false), false);
  assert.equal(canViewRequest(donor, { ...request, status: "fulfilled" }, true), true);
});

test("volunteers can browse active requests and revisit requests they responded to", () => {
  const volunteer = { _id: donorId, role: "volunteer" };
  const request = {
    requester: requesterId,
    status: "open",
    hospitalVerificationStatus: "verified",
    workflowStatus: "verified",
  };

  assert.equal(canViewRequest(volunteer, request, false), true);
  assert.equal(canViewRequest(volunteer, { ...request, status: "fulfilled" }, false), false);
  assert.equal(canViewRequest(volunteer, { ...request, status: "fulfilled" }, true), true);
});

test("hospital-name search is literal and preserves donor visibility limits", () => {
  const filter = buildBloodRequestFilter(
    { _id: donorId, role: "donor" },
    { hospitalName: "A+B (Clinic)", city: "Mysore", bloodGroup: "O+" },
  );

  assert.deepEqual(filter, {
    isDemo: { $ne: true },
    status: { $in: ["open", "in_progress"] },
    hospitalVerificationStatus: "verified",
    workflowStatus: { $in: ["verified", "donor_response_received", "blood_arranged"] },
    bloodGroup: "O+",
    city: { $regex: "Mysore", $options: "i" },
    hospitalName: { $regex: "A\\+B \\(Clinic\\)", $options: "i" },
  });
  assert.equal(new RegExp(filter.hospitalName.$regex, "i").test("A+B (Clinic)"), true);
  assert.equal(new RegExp(filter.hospitalName.$regex, "i").test("AAAB Clinic"), false);
});

test("request owners can search only their own requests", () => {
  assert.deepEqual(
    buildBloodRequestFilter(
      { _id: requesterId, role: "requester" },
      { hospitalName: "City Blood Bank", status: "open" },
    ),
    {
      isDemo: { $ne: true },
      requester: requesterId,
      status: "open",
      hospitalName: { $regex: "City Blood Bank", $options: "i" },
    },
  );
});

test("public request records hide patient references and private coordination notes", () => {
  const request = {
    _id: "request-id",
    bloodGroup: "O+",
    component: "whole_blood",
    quantity: 2,
    priority: "emergency",
    city: "Mysuru",
    status: "open",
    patientReference: "private-case-42",
    guestPatientName: "Private Patient",
    guestContactPhone: "+1 555 010 0100",
    notes: "private coordination note",
    statusHistory: [{ status: "open", note: "internal note", changedAt: new Date(0) }],
    priorityHistory: [{
      toPriority: "emergency",
      actor: requesterId,
      reason: "Clinician has confirmed the request is time-critical",
      changedAt: new Date(0),
    }],
    createdAt: new Date(0),
    updatedAt: new Date(0),
  };
  const record = publicRequestRecord(request, false);

  assert.equal(record.patientReference, undefined);
  assert.equal(record.guestPatientName, undefined);
  assert.equal(record.guestContactPhone, undefined);
  assert.equal(record.notes, undefined);
  assert.equal(record.statusHistory[0].note, undefined);
  assert.equal(record.priorityHistory, undefined);
  assert.equal(record.bloodGroup, "O+");
  assert.equal(publicRequestRecord(request, true).priorityHistory[0].reason,
    "Clinician has confirmed the request is time-critical");
  assert.equal(publicRequestRecord(request, true).guestPatientName, "Private Patient");
});
