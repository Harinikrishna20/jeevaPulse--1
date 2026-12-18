const express = require("express");
const rateLimit = require("express-rate-limit");
const { body } = require("express-validator");
const {
  changePassword,
  getCurrentUser,
  googleLogin,
  login,
  logout,
  register,
  requestPasswordReset,
  resetPassword,
} = require("../controllers/auth-controller");
const { emailServiceConfigured } = require("../services/email-service");
const { authenticate } = require("../middleware/authenticate");
const { validateRequest } = require("../middleware/validation");
const { loginAccountTypes, publicRegistrationRoles } = require("../utils/account-roles");
const AppError = require("../utils/app-error");

const router = express.Router();
const passwordValidators = (field) => body(field)
  .isString()
  .withMessage("Password is required")
  .bail()
  .isLength({ min: 8 })
  .withMessage("Password must contain at least 8 characters")
  .bail()
  .custom((password) => Buffer.byteLength(password, "utf8") <= 72)
  .withMessage("Password must be no more than 72 bytes");

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many login attempts. Please try again later." },
});

const googleLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many Google sign-in attempts. Please try again later." },
});

const passwordResetLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many password reset requests. Please try again later." },
});

function requireAuthenticationConfiguration(_request, _response, next) {
  if (!process.env.JWT_SECRET || Buffer.byteLength(process.env.JWT_SECRET, "utf8") < 32) {
    return next(new AppError(503, "Authentication is not configured. Set JWT_SECRET to at least 32 characters."));
  }
  return next();
}

function requireEmailConfiguration(_request, _response, next) {
  if (!emailServiceConfigured()) {
    return next(new AppError(503, "Password reset email is unavailable until SMTP settings are configured."));
  }
  return next();
}

function requireGoogleConfiguration(_request, _response, next) {
  if (!process.env.GOOGLE_CLIENT_ID?.trim()) {
    return next(new AppError(503, "Google sign-in is unavailable until GOOGLE_CLIENT_ID is configured."));
  }
  return next();
}

router.post("/register", requireAuthenticationConfiguration, [
  body("fullName").isString().trim().isLength({ min: 2, max: 80 }).withMessage("Name must be 2 to 80 characters"),
  body("email").trim().toLowerCase().isEmail().withMessage("Enter a valid email address"),
  passwordValidators("password"),
  body("dateOfBirth").isISO8601({ strict: true, strictSeparator: true }).toDate()
    .custom((dateOfBirth) => dateOfBirth <= new Date())
    .withMessage("Enter a valid date of birth that is not in the future"),
  body("role").optional().isIn(publicRegistrationRoles)
    .withMessage("Individual accounts use the common user account type"),
], validateRequest, register);

router.post("/login", requireAuthenticationConfiguration, loginLimiter, [
  body("email").trim().toLowerCase().isEmail().withMessage("Enter a valid email address"),
  passwordValidators("password"),
  body("accountType").optional().isIn(loginAccountTypes)
    .withMessage("Choose User, Hospital, or Admin login"),
], validateRequest, login);

router.post("/google", requireAuthenticationConfiguration, requireGoogleConfiguration, googleLoginLimiter, [
  body("credential").isString().isLength({ min: 100, max: 8192 })
    .withMessage("A valid Google credential is required"),
], validateRequest, googleLogin);

router.post("/password-reset/request", passwordResetLimiter, requireEmailConfiguration, [
  body("email").trim().toLowerCase().isEmail().withMessage("Enter a valid email address"),
], validateRequest, requestPasswordReset);

router.post("/password-reset/confirm", passwordResetLimiter, [
  body("token").isString().isLength({ min: 64, max: 64 }).isHexadecimal()
    .withMessage("Password reset token is invalid"),
  passwordValidators("newPassword"),
], validateRequest, resetPassword);

router.get("/me", requireAuthenticationConfiguration, authenticate, getCurrentUser);
router.post("/logout", requireAuthenticationConfiguration, authenticate, logout);
router.post("/change-password", requireAuthenticationConfiguration, authenticate, [
  passwordValidators("currentPassword"),
  passwordValidators("newPassword"),
], validateRequest, changePassword);

module.exports = router;
