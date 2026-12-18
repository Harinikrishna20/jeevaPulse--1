const assert = require("node:assert/strict");
const test = require("node:test");
const { AdminAuditEvent } = require("../models/AdminAuditEvent");
const { Hospital } = require("../models/Hospital");
const { HospitalStaff } = require("../models/HospitalStaff");
const { decideHospitalVerification } = require("../controllers/admin-hospital-controller");

const adminId = "507f1f77bcf86cd799439011";
const hospitalId = "507f1f77bcf86cd799439012";

function responseStub() {
  return {
    body: null,
    json(body) {
      this.body = body;
      return this;
    },
  };
}

async function runDecision(t, decision, reason) {
  const originals = {
    findById: Hospital.findById,
    findOneAndUpdate: Hospital.findOneAndUpdate,
    updateMany: HospitalStaff.updateMany,
    auditCreate: AdminAuditEvent.create,
  };
  const current = {
    _id: hospitalId,
    hospitalName: "Pending Hospital",
    verificationStatus: "pending",
    isActive: true,
  };
  let update;
  let auditEvent;
  Hospital.findById = async () => current;
  Hospital.findOneAndUpdate = async (_filter, updateValue) => {
    update = updateValue.$set;
    return { ...current, ...update };
  };
  HospitalStaff.updateMany = async (_filter, updateValue) => {
    update = { ...update, staffStatus: updateValue.$set.accountStatus };
  };
  AdminAuditEvent.create = async (event) => {
    auditEvent = event;
    return {};
  };
  t.after(() => {
    Hospital.findById = originals.findById;
    Hospital.findOneAndUpdate = originals.findOneAndUpdate;
    HospitalStaff.updateMany = originals.updateMany;
    AdminAuditEvent.create = originals.auditCreate;
  });

  const response = responseStub();
  await decideHospitalVerification({
    params: { id: hospitalId },
    user: { _id: adminId },
    body: { decision, ...(reason ? { reason } : {}) },
  }, response);
  return { update, auditEvent, response };
}

test("admin approval is a human decision, preserves account status, and is audited", async (t) => {
  const { update, auditEvent, response } = await runDecision(t, "approve");
  assert.equal(update.verificationStatus, "verified");
  assert.equal(update.isActive, undefined);
  assert.equal(auditEvent.action, "hospital_verification_decision");
  assert.equal(auditEvent.toValue, "approved");
  assert.equal(response.body.hospital.verificationStatus, "verified");
});

test("admin rejection disables the hospital account and records the decision", async (t) => {
  const { update, auditEvent } = await runDecision(t, "reject", "Registration details could not be confirmed.");
  assert.equal(update.verificationStatus, "rejected");
  assert.equal(update.isActive, false);
  assert.equal(update.verificationNotes, "Registration details could not be confirmed.");
  assert.equal(auditEvent.action, "hospital_verification_decision");
  assert.equal(auditEvent.toValue, "rejected");
});

test("additional-document requests keep verification pending and are audited separately", async (t) => {
  const { update, auditEvent } = await runDecision(t, "request_documents", "Please upload the current registration license.");
  assert.equal(update.verificationStatus, "pending");
  assert.equal(update.verificationNotes, "Please upload the current registration license.");
  assert.equal(auditEvent.action, "hospital_additional_documents");
  assert.equal(auditEvent.toValue, "additional_documents_requested");
});
