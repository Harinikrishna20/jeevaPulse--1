const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const test = require("node:test");
const { User } = require("../models/User");
const {
  updateEmailNotificationPreference,
  verifyEmailNotificationPreference,
} = require("../controllers/profile-controller");

test("email notification confirmation consumes a hashed, expiring one-time token", async () => {
  const originalFindOneAndUpdate = User.findOneAndUpdate;
  const token = "a".repeat(43);
  let query;
  let update;
  User.findOneAndUpdate = async (filter, updateDocument) => {
    query = filter;
    update = updateDocument;
    return { _id: "507f1f77bcf86cd799439011" };
  };
  const response = {
    json(payload) {
      this.payload = payload;
      return this;
    },
  };

  try {
    await verifyEmailNotificationPreference({ body: { token } }, response);
  } finally {
    User.findOneAndUpdate = originalFindOneAndUpdate;
  }

  assert.equal(query.emailNotificationsVerificationTokenHash,
    crypto.createHash("sha256").update(token).digest("hex"));
  assert.notEqual(query.emailNotificationsVerificationTokenHash, token);
  assert.ok(query.emailNotificationsVerificationExpiresAt.$gt instanceof Date);
  assert.equal(query.isActive, true);
  assert.equal(update.$set.emailNotificationsEnabled, true);
  assert.equal(update.$set.emailNotificationsPending, false);
  assert.ok(update.$set.emailNotificationsVerifiedAt instanceof Date);
  assert.equal(update.$unset.emailNotificationsVerificationTokenHash, 1);
  assert.deepEqual(response.payload, {
    emailNotificationsEnabled: true,
    confirmationPending: false,
  });
});

test("disabling email notifications clears pending confirmation credentials", async () => {
  const originalFindByIdAndUpdate = User.findByIdAndUpdate;
  let update;
  User.findByIdAndUpdate = async (_id, updateDocument) => {
    update = updateDocument;
    return { _id: "507f1f77bcf86cd799439011" };
  };
  const response = {
    json(payload) {
      this.payload = payload;
      return this;
    },
  };

  try {
    await updateEmailNotificationPreference({
      user: { _id: "507f1f77bcf86cd799439011" },
      body: { enabled: false },
    }, response);
  } finally {
    User.findByIdAndUpdate = originalFindByIdAndUpdate;
  }

  assert.equal(update.$set.emailNotificationsEnabled, false);
  assert.equal(update.$set.emailNotificationsPending, false);
  assert.equal(update.$unset.emailNotificationsVerificationTokenHash, 1);
  assert.equal(update.$unset.emailNotificationsVerificationExpiresAt, 1);
  assert.deepEqual(response.payload, {
    emailNotificationsEnabled: false,
    confirmationPending: false,
  });
});
