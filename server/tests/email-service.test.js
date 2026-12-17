const assert = require("node:assert/strict");
const test = require("node:test");
const nodemailer = require("nodemailer");
const emailService = require("../services/email-service");

const emailSettingNames = [
  "EMAIL_HOST",
  "EMAIL_PORT",
  "EMAIL_USER",
  "EMAIL_PASSWORD",
  "EMAIL_FROM",
  "EMAIL_SECURE",
  "CLIENT_ORIGIN",
];

test("notification email uses configured SMTP and links only to JeevaPulse pages", async () => {
  const previousSettings = Object.fromEntries(emailSettingNames.map((name) => [name, process.env[name]]));
  const originalCreateTransport = nodemailer.createTransport;
  const messages = [];
  let transportOptions;
  process.env.EMAIL_HOST = "smtp.example.test";
  process.env.EMAIL_PORT = "587";
  process.env.EMAIL_USER = "mailer";
  process.env.EMAIL_PASSWORD = "not-a-real-password";
  process.env.EMAIL_FROM = "notifications@example.test";
  delete process.env.EMAIL_SECURE;
  process.env.CLIENT_ORIGIN = "https://app.example.test";
  nodemailer.createTransport = (options) => {
    transportOptions = options;
    return { sendMail: async (message) => messages.push(message) };
  };

  try {
    await emailService.sendNotificationEmail(
      { email: "person@example.test" },
      {
        title: "Request updated",
        message: "A request has been updated.",
        resourceId: "private-resource-id",
      },
    );
  } finally {
    nodemailer.createTransport = originalCreateTransport;
    for (const [name, value] of Object.entries(previousSettings)) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
  }

  assert.equal(transportOptions.secure, false);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].to, "person@example.test");
  assert.equal(messages[0].subject, "JeevaPulse: Request updated");
  assert.match(messages[0].text, /https:\/\/app\.example\.test\/notifications/);
  assert.match(messages[0].text, /https:\/\/app\.example\.test\/profile/);
  assert.doesNotMatch(messages[0].text, /private-resource-id/);
});
