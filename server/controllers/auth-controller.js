const bcrypt = require("bcryptjs");
const crypto = require("node:crypto");
const { OAuth2Client } = require("google-auth-library");
const { User } = require("../models/User");
const { HospitalStaff } = require("../models/HospitalStaff");
const { createAccessToken } = require("../services/token-service");
const { sendPasswordResetEmail } = require("../services/email-service");
const { roleMatchesLoginType } = require("../utils/account-roles");
const AppError = require("../utils/app-error");

const passwordCost = 12;
const googleOAuthClient = new OAuth2Client();

async function publicSessionUser(user) {
  const record = user.toJSON();
  const staff = ["hospital", "blood_bank"].includes(user.role)
    ? await HospitalStaff.findOne({
      userId: user._id,
      accountStatus: "active",
    })
      .populate("hospitalId", "hospitalName verificationStatus isActive")
      .lean()
    : null;
  record.hospitalStaff = staff?.hospitalId?.isActive
    && ["pending", "verified"].includes(staff.hospitalId.verificationStatus)
    ? {
      hospitalId: staff.hospitalId._id,
      hospitalName: staff.hospitalId.hospitalName,
      verificationStatus: staff.hospitalId.verificationStatus,
      permissions: staff.permissions,
    }
    : null;
  return record;
}

async function publicSession(user) {
  return {
    token: createAccessToken(user),
    user: await publicSessionUser(user),
  };
}

async function register(request, response) {
  const {
    fullName,
    email,
    password,
    dateOfBirth,
  } = request.body;

  const existingUser = await User.exists({ email });
  if (existingUser) {
    return response.status(409).json({ error: "An account with this email already exists" });
  }

  const user = new User({
    fullName,
    email,
    passwordHash: await bcrypt.hash(password, passwordCost),
    role: "user",
    dateOfBirth,
    verificationStatus: "not_required",
  });

  await user.save();
  return response.status(201).json(await publicSession(user));
}

async function login(request, response) {
  const { email, password } = request.body;
  const accountType = request.body.accountType || "user";
  const user = await User.findOne({ email }).select("+passwordHash +tokenVersion");

  if (!user || !(await user.comparePassword(password))
    || !roleMatchesLoginType(user.role, accountType)) {
    return response.status(401).json({ error: "Email or password is incorrect" });
  }

  if (accountType === "hospital") {
    if (!user.isActive) {
      return response.status(403).json({ error: "Hospital account is inactive. Contact a JeevaPulse administrator." });
    }
    const assignment = await HospitalStaff.findOne({
      userId: user._id,
      accountStatus: "active",
    })
      .populate("hospitalId", "verificationStatus isActive")
      .lean();
    if (!assignment?.hospitalId?.isActive
      || !["pending", "verified"].includes(assignment.hospitalId.verificationStatus)) {
      return response.status(403).json({ error: "Hospital account is not activated or has been rejected. Contact a JeevaPulse administrator." });
    }
  } else if (!user.isActive) {
    return response.status(401).json({ error: "Email or password is incorrect" });
  }

  return response.json(await publicSession(user));
}

async function verifyGoogleCredential(credential, audience, oauthClient = googleOAuthClient) {
  let ticket;
  try {
    ticket = await oauthClient.verifyIdToken({ idToken: credential, audience });
  } catch {
    throw new AppError(401, "Google sign-in could not verify this account. Try again.");
  }

  const payload = ticket.getPayload();
  if (
    !payload?.sub
    || !payload.email
    || payload.email_verified !== true
  ) {
    throw new AppError(401, "Use a Google account with a verified email address.");
  }
  if (typeof payload.name !== "string" || payload.name.trim().length < 2) {
    throw new AppError(401, "Google did not provide a profile name. Add your name to your Google profile or use email and password.");
  }

  return {
    googleId: payload.sub,
    email: payload.email.trim().toLowerCase(),
    fullName: payload.name.trim().slice(0, 80),
  };
}

async function googleLogin(request, response) {
  const identity = await verifyGoogleCredential(
    request.body.credential,
    process.env.GOOGLE_CLIENT_ID,
  );
  let user = await User.findOne({ googleId: identity.googleId }).select("+tokenVersion");

  if (user && !roleMatchesLoginType(user.role, "user")) {
    throw new AppError(403, "Google sign-in is only available for user accounts.");
  }

  if (!user) {
    user = await User.findOne({ email: identity.email }).select("+googleId +tokenVersion");
    if (user) {
      if (!roleMatchesLoginType(user.role, "user")) {
        throw new AppError(403, "Google sign-in is only available for user accounts.");
      }
      if (user.googleId && user.googleId !== identity.googleId) {
        throw new AppError(409, "This email is already linked to another Google account.");
      }
      user.googleId = identity.googleId;
      if (!user.isActive) {
        throw new AppError(403, "This account is inactive. Contact JeevaPulse support.");
      }
      try {
        await user.save();
      } catch (error) {
        if (error.code === 11000) {
          throw new AppError(409, "This Google account is already linked to another JeevaPulse account.");
        }
        throw error;
      }
    } else {
      user = new User({
        fullName: identity.fullName,
        email: identity.email,
        passwordHash: await bcrypt.hash(crypto.randomBytes(32).toString("hex"), passwordCost),
        googleId: identity.googleId,
        role: "user",
        verificationStatus: "not_required",
      });
      try {
        await user.save();
      } catch (error) {
        if (error.code === 11000) {
          const googleAccount = await User.findOne({ googleId: identity.googleId }).select("+tokenVersion");
          if (googleAccount && googleAccount.email === identity.email && googleAccount.isActive) {
            user = googleAccount;
          } else {
            throw new AppError(409, "A JeevaPulse account with this Google email already exists.");
          }
        } else {
          throw error;
        }
      }
    }
  }

  if (!user.isActive) {
    throw new AppError(403, "This account is inactive. Contact JeevaPulse support.");
  }
  return response.json(await publicSession(user));
}

async function getCurrentUser(request, response) {
  return response.json({ user: await publicSessionUser(request.user) });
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
  googleLogin,
  login,
  logout,
  register,
  requestPasswordReset,
  resetPassword,
  verifyGoogleCredential,
};
