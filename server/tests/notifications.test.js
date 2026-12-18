const assert = require("node:assert/strict");
const test = require("node:test");
const mongoose = require("mongoose");
const { User } = require("../models/User");
const { Notification } = require("../models/Notification");
const emailService = require("../services/email-service");
const {
  createUserNotifications,
  notifyActiveAdminsOfEmergency,
  notifyAfterAction,
} = require("../services/notification-service");

const recipientId = "507f1f77bcf86cd799439011";
const actorId = "507f1f77bcf86cd799439012";
const requestId = "507f1f77bcf86cd799439013";

test("notification model requires a valid recipient, event type, and resource", async () => {
  const notification = new Notification({
    recipient: recipientId,
    type: "donor_response",
    title: "A donor responded",
    message: "A donor has expressed interest in your blood request.",
    resourceType: "blood_request",
    resourceId: requestId,
    dedupeKey: "event-1",
  });

  await notification.validate();
  assert.equal(notification.readAt, null);

  notification.type = "priority_reason";
  await assert.rejects(notification.validate(), (error) => Boolean(error.errors.type));

  notification.type = "donation_verified";
  notification.resourceType = "donation_record";
  await notification.validate();
  notification.type = "donation_submitted";
  await notification.validate();
  notification.type = "volunteer_response";
  notification.resourceType = "blood_request";
  await notification.validate();
  notification.type = "organization_verified";
  notification.resourceType = "organization";
  await notification.validate();
  notification.type = "emergency_attention";
  notification.resourceType = "blood_request";
  await notification.validate();
  notification.type = "inventory_alert";
  notification.resourceType = "inventory";
  await notification.validate();
});

test("emergency attention alerts active administrators but excludes the acting administrator", async () => {
  const originalDistinct = User.distinct;
  const originalFindOneAndUpdate = Notification.findOneAndUpdate;
  const calls = [];
  User.distinct = async (field, filter) => {
    assert.equal(field, "_id");
    assert.deepEqual(filter, { role: "admin", isActive: true });
    return [actorId, recipientId];
  };
  Notification.findOneAndUpdate = (filter, update) => {
    calls.push({ filter, update });
    return Promise.resolve({});
  };

  try {
    await notifyActiveAdminsOfEmergency({
      actorId,
      title: "Emergency-priority request needs review",
      message: "Internal alert only; no dispatch.",
      resourceId: requestId,
      eventKey: "emergency-request-1",
    });
  } finally {
    User.distinct = originalDistinct;
    Notification.findOneAndUpdate = originalFindOneAndUpdate;
  }

  assert.equal(calls.length, 1);
  assert.equal(calls[0].filter.recipient, recipientId);
  assert.equal(calls[0].update.$setOnInsert.type, "emergency_attention");
  assert.equal(calls[0].update.$setOnInsert.resourceType, "blood_request");
  assert.equal(calls[0].update.$setOnInsert.resourceId, requestId);
});

test("notification service deduplicates recipients and excludes the actor", async () => {
  const originalFindOneAndUpdate = Notification.findOneAndUpdate;
  const calls = [];
  Notification.findOneAndUpdate = (filter, update, options) => {
    calls.push({ filter, update, options });
    return Promise.resolve({});
  };
  const session = { marker: "transaction-session" };

  try {
    await createUserNotifications({
      recipientIds: [recipientId, recipientId, actorId],
      actorId: new mongoose.Types.ObjectId(actorId),
      type: "donor_response",
      title: "A donor responded",
      message: "A donor has expressed interest in your blood request.",
      resourceType: "blood_request",
      resourceId: requestId,
      eventKey: "response-1",
      session,
    });
  } finally {
    Notification.findOneAndUpdate = originalFindOneAndUpdate;
  }

  assert.equal(calls.length, 1);
  assert.equal(calls[0].filter.recipient, recipientId);
  assert.equal(calls[0].filter.dedupeKey, `response-1:${recipientId}`);
  assert.equal(calls[0].options.session, session);
  assert.equal(calls[0].update.$setOnInsert.resourceId, requestId);
  assert.equal(calls[0].update.$setOnInsert.actor, actorId);
});

test("only newly created in-app notifications are emailed to opted-in accounts", async () => {
  const originalFindOneAndUpdate = Notification.findOneAndUpdate;
  const originalUserFind = User.find;
  const originalSendEmail = emailService.sendNotificationEmail;
  const sentEmails = [];
  let notificationIsNew = true;
  let preferenceLookups = 0;
  Notification.findOneAndUpdate = async (filter, update) => ({
    lastErrorObject: notificationIsNew
      ? { upserted: requestId }
      : { updatedExisting: true, n: 1 },
    value: { ...update.$setOnInsert, recipient: filter.recipient },
  });
  User.find = (filter) => {
    preferenceLookups += 1;
    assert.deepEqual(filter, {
      _id: { $in: [recipientId] },
      isActive: true,
      emailNotificationsEnabled: true,
      emailNotificationsVerifiedAt: { $ne: null },
    });
    return {
      select() {
        return {
          lean: async () => [{ _id: recipientId, email: "recipient@example.com" }],
        };
      },
    };
  };
  emailService.sendNotificationEmail = async (user, notification) => {
    sentEmails.push({ user, notification });
  };

  try {
    await notifyAfterAction(() => createUserNotifications({
      recipientIds: [recipientId, actorId],
      actorId,
      type: "request_status",
      title: "Request updated",
      message: "A request has been updated.",
      resourceType: "blood_request",
      resourceId: requestId,
      eventKey: "request-status-1",
    }));
    notificationIsNew = false;
    await notifyAfterAction(() => createUserNotifications({
      recipientIds: [recipientId, actorId],
      actorId,
      type: "request_status",
      title: "Request updated",
      message: "A request has been updated.",
      resourceType: "blood_request",
      resourceId: requestId,
      eventKey: "request-status-1",
    }));
  } finally {
    Notification.findOneAndUpdate = originalFindOneAndUpdate;
    User.find = originalUserFind;
    emailService.sendNotificationEmail = originalSendEmail;
  }

  assert.equal(sentEmails.length, 1);
  assert.equal(preferenceLookups, 1);
  assert.equal(sentEmails[0].user.email, "recipient@example.com");
  assert.equal(sentEmails[0].notification.title, "Request updated");
});

test("email delivery failures return an explicit warning after the in-app action succeeds", async () => {
  const originalUserFind = User.find;
  const originalSendEmail = emailService.sendNotificationEmail;
  const originalConsoleError = console.error;
  let loggedError;
  User.find = () => ({
    select() {
      return {
        lean: async () => [{ _id: recipientId, email: "recipient@example.com" }],
      };
    },
  });
  emailService.sendNotificationEmail = async () => {
    throw new Error("SMTP unavailable");
  };
  console.error = (...args) => {
    loggedError = args;
  };

  try {
    const warning = await notifyAfterAction(async () => [{
      recipient: recipientId,
      title: "Request updated",
      message: "A request has been updated.",
    }]);
    assert.equal(warning, "In-app notification was saved, but one or more opted-in email alerts could not be delivered.");
    assert.equal(loggedError[0], "In-app notification was saved, but email delivery failed:");
    assert.equal(loggedError[1].message, "SMTP unavailable");
  } finally {
    User.find = originalUserFind;
    emailService.sendNotificationEmail = originalSendEmail;
    console.error = originalConsoleError;
  }
});

test("post-action notification failures return an explicit warning", async () => {
  const originalConsoleError = console.error;
  let loggedError;
  console.error = (...args) => {
    loggedError = args;
  };

  try {
    const warning = await notifyAfterAction(async () => {
      throw new Error("storage unavailable");
    });
    assert.equal(warning, "The action was saved, but some in-app notifications could not be saved.");
    assert.equal(loggedError[0], "Primary action succeeded, but in-app notification persistence failed:");
    assert.equal(loggedError[1].message, "storage unavailable");
  } finally {
    console.error = originalConsoleError;
  }
});
