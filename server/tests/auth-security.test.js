const assert = require("node:assert/strict");
const test = require("node:test");
const { User } = require("../models/User");
const { canAccessRoles } = require("../middleware/authorize");
const { createAccessToken, verifyAccessToken } = require("../services/token-service");
const { publicRegistrationRoles } = require("../utils/account-roles");

test("public registration does not allow administrator accounts", () => {
  assert.equal(publicRegistrationRoles.includes("admin"), false);
  assert.deepEqual(publicRegistrationRoles, ["user"]);
});

test("common user accounts can access donation and request workflows", () => {
  const user = { role: "user" };
  assert.equal(canAccessRoles(user, ["donor"]), true);
  assert.equal(canAccessRoles(user, ["requester"]), true);
  assert.equal(canAccessRoles(user, ["admin"]), false);
  assert.equal(canAccessRoles(user, ["hospital"]), false);
});

test("organization permissions require administrator verification", () => {
  assert.equal(canAccessRoles({ role: "hospital", verificationStatus: "pending" }, ["hospital"]), false);
  assert.equal(canAccessRoles({ role: "blood_bank", verificationStatus: "rejected" }, ["blood_bank"]), false);
  assert.equal(canAccessRoles({ role: "hospital", verificationStatus: "verified" }, ["hospital"]), true);
  assert.equal(canAccessRoles({ role: "donor" }, ["hospital"]), false);
});

test("access tokens carry user identity and session version", () => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-secret-value-with-at-least-32-characters";

  try {
    const token = createAccessToken({
      _id: "507f1f77bcf86cd799439011",
      tokenVersion: 4,
    });
    const payload = verifyAccessToken(token);
    assert.equal(payload.sub, "507f1f77bcf86cd799439011");
    assert.equal(payload.ver, 4);
    assert.equal(payload.iss, "jeevapulse-api");
    assert.equal(payload.aud, "jeevapulse-client");
  } finally {
    if (previousSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = previousSecret;
    }
  }
});

test("serialized user records omit password and session secrets", () => {
  const user = new User({
    fullName: "Example Donor",
    email: "donor@example.com",
    passwordHash: "hashed-password",
    googleId: "google-subject",
    role: "donor",
    tokenVersion: 3,
    passwordResetTokenHash: "hashed-reset-token",
    passwordResetExpiresAt: new Date(),
  });

  const record = user.toJSON();
  assert.equal(record.passwordHash, undefined);
  assert.equal(record.googleId, undefined);
  assert.equal(record.tokenVersion, undefined);
  assert.equal(record.passwordResetTokenHash, undefined);
  assert.equal(record.passwordResetExpiresAt, undefined);
});

test("Google account identifiers have a unique sparse index", () => {
  const googleIndex = User.schema.indexes().find(([fields, options]) => (
    fields.googleId === 1 && options.unique && options.sparse
  ));
  assert.ok(googleIndex);
  assert.equal(User.schema.path("googleId").options.select, false);
});

test("email notification preferences are off by default and verification secrets stay private", () => {
  const user = new User({
    fullName: "Example Donor",
    email: "donor@example.com",
    passwordHash: "hashed-password",
    role: "donor",
    emailNotificationsVerificationTokenHash: "private-token-hash",
    emailNotificationsVerificationExpiresAt: new Date(),
    emailNotificationsVerificationSentAt: new Date(),
  });

  const record = user.toJSON();
  assert.equal(record.emailNotificationsEnabled, false);
  assert.equal(record.emailNotificationsPending, false);
  assert.equal(record.emailNotificationsVerificationTokenHash, undefined);
  assert.equal(record.emailNotificationsVerificationExpiresAt, undefined);
  assert.equal(record.emailNotificationsVerificationSentAt, undefined);
});
