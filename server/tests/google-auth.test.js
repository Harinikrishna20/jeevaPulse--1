const assert = require("node:assert/strict");
const test = require("node:test");
const { verifyGoogleCredential } = require("../controllers/auth-controller");

test("Google credentials must be verified for the configured audience", async () => {
  let verificationOptions;
  const identity = await verifyGoogleCredential("signed-google-id-token", "google-client-id", {
    async verifyIdToken(options) {
      verificationOptions = options;
      return {
        getPayload: () => ({
          sub: "google-subject",
          email: "Donor@Example.com",
          email_verified: true,
          name: "Example Donor",
        }),
      };
    },
  });

  assert.deepEqual(verificationOptions, {
    idToken: "signed-google-id-token",
    audience: "google-client-id",
  });
  assert.deepEqual(identity, {
    googleId: "google-subject",
    email: "donor@example.com",
    fullName: "Example Donor",
  });
});

test("Google credentials without a verified email are rejected", async () => {
  await assert.rejects(
    verifyGoogleCredential("signed-google-id-token", "google-client-id", {
      async verifyIdToken() {
        return { getPayload: () => ({ sub: "google-subject", email: "donor@example.com", email_verified: false }) };
      },
    }),
    (error) => error.statusCode === 401,
  );
});

test("Google credentials without a profile name are rejected instead of inventing one", async () => {
  await assert.rejects(
    verifyGoogleCredential("signed-google-id-token", "google-client-id", {
      async verifyIdToken() {
        return {
          getPayload: () => ({
            sub: "google-subject",
            email: "donor@example.com",
            email_verified: true,
          }),
        };
      },
    }),
    (error) => error.statusCode === 401 && /profile name/.test(error.message),
  );
});

test("Google verification failures return a safe authentication error", async () => {
  await assert.rejects(
    verifyGoogleCredential("invalid-token", "google-client-id", {
      async verifyIdToken() {
        throw new Error("provider internals");
      },
    }),
    (error) => error.statusCode === 401 && !error.message.includes("provider internals"),
  );
});
