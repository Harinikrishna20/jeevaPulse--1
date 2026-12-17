const assert = require("node:assert/strict");
const test = require("node:test");
const { parsePort, validateRuntimeConfig } = require("../config/runtime-config");

const validProductionEnvironment = {
  NODE_ENV: "production",
  MONGODB_URI: "mongodb+srv://db.example.invalid/jeevapulse",
  JWT_SECRET: "a".repeat(32),
  CLIENT_ORIGIN: "https://app.example.invalid",
};

test("production configuration accepts required database, secret, and HTTPS origin", () => {
  assert.doesNotThrow(() => validateRuntimeConfig(validProductionEnvironment));
});

test("production startup rejects missing or unsafe required configuration", () => {
  assert.throws(
    () => validateRuntimeConfig({ NODE_ENV: "production" }),
    (error) => error.message.includes("MONGODB_URI")
      && error.message.includes("JWT_SECRET")
      && error.message.includes("CLIENT_ORIGIN"),
  );
  assert.throws(
    () => validateRuntimeConfig({
      ...validProductionEnvironment,
      CLIENT_ORIGIN: "http://app.example.invalid/path",
    }),
    /CLIENT_ORIGIN must be an HTTPS origin/,
  );
  assert.throws(
    () => validateRuntimeConfig({
      ...validProductionEnvironment,
      DEMO_DATA_ENABLED: "true",
    }),
    /DEMO_DATA_ENABLED must be false in production/,
  );
});

test("development may start without production credentials", () => {
  assert.doesNotThrow(() => validateRuntimeConfig({ NODE_ENV: "development" }));
});

test("port parsing rejects invalid values instead of silently choosing a default", () => {
  assert.equal(parsePort(undefined), 5000);
  assert.equal(parsePort("8080"), 8080);
  assert.throws(() => parsePort("not-a-port"), /PORT must be a whole number/);
  assert.throws(() => parsePort("0x10"), /PORT must be a whole number/);
  assert.throws(() => parsePort("70000"), /PORT must be a whole number/);
});
