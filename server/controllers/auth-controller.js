const bcrypt = require("bcryptjs");
const crypto = require("node:crypto");
const { User } = require("../models/User");
const { createAccessToken } = require("../services/token-service");
const { sendPasswordResetEmail } = require("../services/email-service");
const { organizationRoles } = require("../utils/account-roles");
const AppError = require("../utils/app-error");

const passwordCost = 12;

function publicSession(user) {
  return {
    token: createAccessToken(user),
    user: user.toJSON(),
  };
}

async function register(request, response) {
  const {
    fullName,
    email,
    password,
    role,
    phone,
    city,
    bloodGroup,
    organizationName,
  } = request.body;

  const existingUser = await User.exists({ email });
  if (existingUser) {
    return response.status(409).json({ error: "An account with this email already exists" });
  }

  const user = new User({
    fullName,
    email,
    passwordHash: await bcrypt.hash(password, passwordCost),
    role,
    phone,
    city,
    bloodGroup: role === "donor" ? bloodGroup : undefined,
    organizationName: organizationRoles.includes(role) ? organizationName : undefined,
    verificationStatus: organizationRoles.includes(role) ? "pending" : "not_required",
  });

  await user.save();
  return response.status(201).json(publicSession(user));
}

async function login(request, response) {
  const { email, password } = request.body;
  const user = await User.findOne({ email }).select("+passwordHash +tokenVersion");

  if (!user || !user.isActive || !(await user.comparePassword(password))) {
    return response.status(401).json({ error: "Email or password is incorrect" });
  }

  return response.json(publicSession(user));
}

async function getCurrentUser(request, response) {
  return response.json({ user: request.user.toJSON() });
}

async function logout(request, response) {
  request.user.tokenVersion += 1;
  await request.user.save();
  return response.status(204).end();
}

async function changePassword(request, response) {
  const user = await User.findById(request.user._id).select("+passwordHash +tokenVersion");
  if (!user || !(await user.comparePassword(request.body.currentPassword))) {
    return response.status(400).json({ error: "Current password is incorrect" });
  }

  user.passwordHash = await bcrypt.hash(request.body.newPassword, passwordCost);
  user.tokenVersion += 1;
  user.passwordResetTokenHash = undefined;
  user.passwordResetExpiresAt = undefined;
  await user.save();
  return response.status(204).end();
}

async function requestPasswordReset(request, response) {
  const user = await User.findOne({ email: request.body.email });
  if (user && user.isActive) {
    const rawToken = crypto.randomBytes(32).toString("hex");
    const ttlMinutes = 60;
    user.passwordResetTokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    user.passwordResetExpiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);
    await user.save();

    try {
      await sendPasswordResetEmail(user, rawToken);
    } catch (error) {
      user.passwordResetTokenHash = undefined;
      user.passwordResetExpiresAt = undefined;
      await user.save();
      console.error("Password reset email delivery failed:", error.message);
      throw new AppError(503, "Password reset email could not be delivered. Check SMTP configuration.");
    }
  }

  return response.status(202).json({
    message: "If an active account matches that email, password reset instructions will be sent.",
  });
}

async function resetPassword(request, response) {
  const tokenHash = crypto.createHash("sha256").update(request.body.token).digest("hex");
  const user = await User.findOne({
    passwordResetTokenHash: tokenHash,
    passwordResetExpiresAt: { $gt: new Date() },
    isActive: true,
  }).select("+passwordResetTokenHash +passwordResetExpiresAt +tokenVersion");

  if (!user) {
    throw new AppError(400, "The password reset link is invalid or has expired");
  }

  user.passwordHash = await bcrypt.hash(request.body.newPassword, passwordCost);
  user.passwordResetTokenHash = undefined;
  user.passwordResetExpiresAt = undefined;
  user.tokenVersion += 1;
  await user.save();
  return response.status(204).end();
}

module.exports = {
  changePassword,
  getCurrentUser,
  login,
  logout,
  register,
  requestPasswordReset,
  resetPassword,
};
