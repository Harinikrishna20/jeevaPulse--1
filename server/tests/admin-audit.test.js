const assert = require("node:assert/strict");
const test = require("node:test");
const { AdminAuditEvent } = require("../models/AdminAuditEvent");
const { listAdminAuditEvents } = require("../controllers/admin-controller");
const { recordAdminAuditEvent } = require("../services/admin-audit-service");

const actorId = "507f1f77bcf86cd799439011";
const resourceId = "507f1f77bcf86cd799439012";

test("administrator audit events validate supported actions and omit free-form details", async () => {
  const event = new AdminAuditEvent({
    actor: actorId,
    action: "request_priority_escalation",
    resourceType: "blood_request",
    resourceId,
    fromValue: "urgent",
    toValue: "emergency",
    reason: "Do not store this private free-form reason",
  });

  await event.validate();
  assert.equal(event.reason, undefined);
  const assignmentEvent = new AdminAuditEvent({
    actor: actorId,
    action: "request_hospital_assignment",
    resourceType: "blood_request",
    resourceId,
    fromValue: "unassigned",
    toValue: "507f1f77bcf86cd799439013",
  });
  await assignmentEvent.validate();
  event.action = "unknown_action";
  await assert.rejects(event.validate(), (error) => Boolean(error.errors.action));
});

test("audit write failure returns a warning without replacing the primary action result", async () => {
  const originalCreate = AdminAuditEvent.create;
  const originalConsoleError = console.error;
  const savedEvents = [];
  AdminAuditEvent.create = async (event) => {
    savedEvents.push(event);
  };
  console.error = () => {};

  try {
    assert.equal(await recordAdminAuditEvent({
      actor: actorId,
      action: "organization_verification",
      resourceType: "organization",
      resourceId,
      fromValue: "pending",
      toValue: "verified",
    }), null);
    assert.equal(savedEvents.length, 1);

    AdminAuditEvent.create = async () => {
      throw new Error("storage unavailable");
    };
    assert.equal(
      await recordAdminAuditEvent({ actor: actorId }),
      "The action was saved, but its administrator audit record could not be saved.",
    );
  } finally {
    AdminAuditEvent.create = originalCreate;
    console.error = originalConsoleError;
  }
});

test("audit history applies pagination and returns only safe event fields", async () => {
  const originalFind = AdminAuditEvent.find;
  const originalCountDocuments = AdminAuditEvent.countDocuments;
  const calls = [];
  const event = {
    _id: "event-id",
    actor: { _id: actorId, fullName: "Admin Name" },
    action: "request_priority_escalation",
    resourceType: "blood_request",
    resourceId,
    fromValue: "urgent",
    toValue: "emergency",
    createdAt: new Date("2026-12-18T00:00:00.000Z"),
  };
  AdminAuditEvent.find = (filter) => {
    calls.push({ filter });
    const query = {
      populate(field, projection) {
        calls.push({ field, projection });
        return query;
      },
      sort(value) {
        calls.push({ sort: value });
        return query;
      },
      skip(value) {
        calls.push({ skip: value });
        return query;
      },
      limit(value) {
        calls.push({ limit: value });
        return query;
      },
      lean: async () => [event],
    };
    return query;
  };
  AdminAuditEvent.countDocuments = async (filter) => {
    calls.push({ countFilter: filter });
    return 21;
  };

  let result;
  try {
    await listAdminAuditEvents({
      query: { action: "request_priority_escalation", page: "2", limit: "10" },
    }, {
      json(value) {
        result = value;
      },
    });
  } finally {
    AdminAuditEvent.find = originalFind;
    AdminAuditEvent.countDocuments = originalCountDocuments;
  }

  assert.deepEqual(calls[0], { filter: { action: "request_priority_escalation" } });
  assert.deepEqual(calls.find((call) => call.skip !== undefined), { skip: 10 });
  assert.deepEqual(calls.find((call) => call.limit !== undefined), { limit: 10 });
  assert.equal(result.pagination.totalPages, 3);
  assert.deepEqual(result.items[0].actor, { id: actorId, name: "Admin Name" });
  assert.equal(result.items[0].reason, undefined);
  assert.equal(result.items[0].resourceId, resourceId);
});
