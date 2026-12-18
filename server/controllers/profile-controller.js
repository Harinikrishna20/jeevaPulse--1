const crypto = require("node:crypto");
const { User, bloodGroups } = require("../models/User");
const {
  emailServiceConfigured,
  sendEmailNotificationConfirmation,
} = require("../services/email-service");
const AppError = require("../utils/app-error");

const verificationLifetimeMs = 30 * 60 * 1000;
const verificationResendCooldownMs = 10 * 60 * 1000;

async function updateProfile(request, response) {
  const updates = {};
  const unset = {};
  for (const field of ["fullName", "phone", "city", "dateOfBirth"]) {
    if (request.body[field] !== undefined && request.body[field] !== "") {
      updates[field] = field === "dateOfBirth" ? new Date(request.body[field]) : request.body[field];
    }
  }

  if (request.body.bloodGroup !== undefined) {
    if (!["user", "donor", "requester", "volunteer"].includes(request.user.role)
      || (request.body.bloodGroup && !bloodGroups.includes(request.body.bloodGroup))) {
      throw new AppError(400, "Choose a valid blood group");
    }
    if (request.body.bloodGroup) {
      updates.bloodGroup = request.body.bloodGroup;
    } else {
      unset.bloodGroup = 1;
    }
  }

  if (Object.keys(updates).length === 0 && Object.keys(unset).length === 0) {
    throw new AppError(400, "Provide at least one profile field to update");
  }

  const updateDocument = {};
  if (Object.keys(updates).length > 0) {
    updateDocument.$set = updates;
  }
  if (Object.keys(unset).length > 0) {
    updateDocument.$unset = unset;
  }

  const user = await User.findByIdAndUpdate(
    request.user._id,
    updateDocument,
    { new: true, runValidators: true },
  );
  if (!user) {
    throw new AppError(404, "Account not found");
  }
  return response.json({ user: user.toJSON() });
}

async function updateEmailNotificationPreference(request, response) {
  if (!request.body.enabled) {
    const user = await User.findByIdAndUpdate(
      request.user._id,
      {
        $set: { emailNotificationsEnabled: false, emailNotificationsPending: false },
        $unset: {
          emailNotificationsVerificationTokenHash: 1,
          emailNotificationsVerificationExpiresAt: 1,
        },
      },
      { new: true, runValidators: true },
    );
    if (!user) {
      throw new AppError(404, "Account not found");
    }
    return response.json({
      emailNotificationsEnabled: false,
      confirmationPending: false,
    });
  }

  const currentUser = await User.findById(request.user._id)
    .select("+emailNotificationsVerificationTokenHash +emailNotificationsVerificationExpiresAt +emailNotificationsVerificationSentAt");
  if (!currentUser) {
    throw new AppError(404, "Account not found");
  }
  if (!currentUser.isActive) {
    throw new AppError(403, "Inactive accounts cannot enable email notifications");
  }
  if (currentUser.emailNotificationsEnabled) {
    return response.json({
      emailNotificationsEnabled: true,
      confirmationPending: false,
    });
  }

  if (currentUser.emailNotificationsVerifiedAt) {
    currentUser.emailNotificationsEnabled = true;
    currentUser.emailNotificationsPending = false;
    await currentUser.save();
    return response.json({
      emailNotificationsEnabled: true,
      confirmationPending: false,
    });
  }

  const now = new Date();
  const cooldownCutoff = new Date(now.getTime() - verificationResendCooldownMs);
  if (
    currentUser.emailNotificationsPending
    && currentUser.emailNotificationsVerificationSentAt
    && currentUser.emailNotificationsVerificationSentAt > cooldownCutoff
  ) {
    return response.json({
      emailNotificationsEnabled: false,
      confirmationPending: true,
      confirmationAlreadySent: true,
    });
  }
  if (!emailServiceConfigured()) {
    throw new AppError(503, "Email notifications are unavailable until SMTP settings are configured.");
  }

  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const user = await User.findOneAndUpdate(
    {
      _id: request.user._id,
      isActive: true,
      emailNotificationsEnabled: false,
      emailNotificationsVerifiedAt: null,
      $or: [
        { emailNotificationsVerificationSentAt: null },
        { emailNotificationsVerificationSentAt: { $lte: cooldownCutoff } },
      ],
    },
    {
      $set: {
        emailNotificationsPending: true,
        emailNotificationsVerificationTokenHash: tokenHash,
        emailNotificationsVerificationExpiresAt: new Date(now.getTime() + verificationLifetimeMs),
        emailNotificationsVerificationSentAt: now,
      },
    },
    { new: true, runValidators: true },
  );
  if (!user) {
    const latestUser = await User.findById(request.user._id)
      .select("+emailNotificationsVerificationSentAt");
    if (latestUser?.emailNotificationsEnabled) {
      return response.json({
        emailNotificationsEnabled: true,
        confirmationPending: false,
      });
    }
    if (latestUser?.emailNotificationsPending) {
      return response.json({
        emailNotificationsEnabled: false,
        confirmationPending: true,
        confirmationAlreadySent: true,
      });
    }
    throw new AppError(429, "Wait before requesting another email confirmation.");
  }

  try {
    await sendEmailNotificationConfirmation(user, rawToken);
  } catch (error) {
    await User.findOneAndUpdate(
      { _id: user._id, emailNotificationsVerificationTokenHash: tokenHash },
      {
        $set: { emailNotificationsPending: false },
        $unset: {
          emailNotificationsVerificationTokenHash: 1,
          emailNotificationsVerificationExpiresAt: 1,
        },
      },
    );
    console.error("Email notification confirmation delivery failed:", error.message);
    throw new AppError(503, "Could not deliver the confirmation email. Try again after the resend cooldown.");
  }

  return response.json({
    emailNotificationsEnabled: false,
    confirmationPending: true,
    confirmationAlreadySent: false,
  });
}

async function verifyEmailNotificationPreference(request, response) {
  const tokenHash = crypto.createHash("sha256").update(request.body.token).digest("hex");
  const user = await User.findOneAndUpdate(
    {
      emailNotificationsVerificationTokenHash: tokenHash,
      emailNotificationsVerificationExpiresAt: { $gt: new Date() },
      isActive: true,
    },
    {
      $set: {
        emailNotificationsEnabled: true,
        emailNotificationsPending: false,
        emailNotificationsVerifiedAt: new Date(),
      },
      $unset: {
        emailNotificationsVerificationTokenHash: 1,
        emailNotificationsVerificationExpiresAt: 1,
      },
    },
    { new: true, runValidators: true },
  );
  if (!user) {
    throw new AppError(400, "The email notification confirmation link is invalid or has expired");
  }

  return response.json({
    emailNotificationsEnabled: true,
    confirmationPending: false,
  });
}

module.exports = {
  updateEmailNotificationPreference,
  updateProfile,
  verifyEmailNotificationPreference,
};
