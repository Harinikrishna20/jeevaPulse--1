const nodemailer = require("nodemailer");
const AppError = require("../utils/app-error");

const requiredEmailSettings = [
  "EMAIL_HOST",
  "EMAIL_PORT",
  "EMAIL_USER",
  "EMAIL_PASSWORD",
  "EMAIL_FROM",
];

function emailServiceConfigured() {
  const port = Number(process.env.EMAIL_PORT);
  return requiredEmailSettings.every((name) => Boolean(process.env[name]))
    && Number.isInteger(port)
    && port > 0
    && port <= 65535
    && ["true", "false"].includes((process.env.EMAIL_SECURE || "false").toLowerCase());
}

function createTransporter() {
  if (!emailServiceConfigured()) {
    throw new AppError(503, "Email delivery is not configured correctly.");
  }

  return nodemailer.createTransport({
    host: process.env.EMAIL_HOST,
    port: Number(process.env.EMAIL_PORT),
    secure: (process.env.EMAIL_SECURE || "false").toLowerCase() === "true",
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASSWORD,
    },
  });
}

function clientUrl(path) {
  const origin = process.env.CLIENT_ORIGIN || "http://localhost:5173";
  return new URL(path, origin);
}

async function sendPasswordResetEmail(user, token) {
  const resetUrl = clientUrl("/reset-password");
  resetUrl.searchParams.set("token", token);

  await createTransporter().sendMail({
    from: process.env.EMAIL_FROM,
    to: user.email,
    subject: "Reset your JeevaPulse password",
    text: [
      `Hello ${user.fullName},`,
      "",
      "Use the link below to set a new password. The link expires in 60 minutes and can only be used once.",
      resetUrl.toString(),
      "",
      "If you did not request this, you can ignore this email.",
    ].join("\n"),
  });
}

async function sendEmailNotificationConfirmation(user, token) {
  const confirmationUrl = clientUrl("/verify-email-notifications");
  confirmationUrl.searchParams.set("token", token);

  await createTransporter().sendMail({
    from: process.env.EMAIL_FROM,
    to: user.email,
    subject: "Confirm JeevaPulse email notifications",
    text: [
      "A request was made to enable email notifications for your JeevaPulse account.",
      "",
      "Confirm this address using the link below. The link expires in 30 minutes and can only be used once.",
      confirmationUrl.toString(),
      "",
      "If you did not request this, you can ignore this email.",
    ].join("\n"),
  });
}

async function sendNotificationEmail(user, notification) {
  const notificationsUrl = clientUrl("/notifications");
  const preferencesUrl = clientUrl("/profile");

  await createTransporter().sendMail({
    from: process.env.EMAIL_FROM,
    to: user.email,
    subject: `JeevaPulse: ${notification.title}`,
    text: [
      "You have a new JeevaPulse notification.",
      "",
      notification.title,
      notification.message,
      "",
      "View notifications:",
      notificationsUrl.toString(),
      "",
      "Manage email preferences:",
      preferencesUrl.toString(),
    ].join("\n"),
  });
}

module.exports = {
  emailServiceConfigured,
  sendEmailNotificationConfirmation,
  sendNotificationEmail,
  sendPasswordResetEmail,
};
