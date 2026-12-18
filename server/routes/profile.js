const express = require("express");
const rateLimit = require("express-rate-limit");
const { body } = require("express-validator");
const {
  updateEmailNotificationPreference,
  updateProfile,
  verifyEmailNotificationPreference,
} = require("../controllers/profile-controller");
const { authenticate } = require("../middleware/authenticate");
const { validateRequest } = require("../middleware/validation");

const router = express.Router();

const emailNotificationRequestLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 3,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many email confirmation requests. Try again later." },
});

const emailNotificationVerifyLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many confirmation attempts. Try again later." },
});

function limitEmailNotificationOptIn(request, response, next) {
  if (!request.body.enabled) {
    return next();
  }
  return emailNotificationRequestLimiter(request, response, next);
}

router.post(
  "/email-notifications/verify",
  emailNotificationVerifyLimiter,
  body("token").isString().matches(/^[A-Za-z0-9_-]{43}$/)
    .withMessage("Confirmation token is invalid"),
  validateRequest,
  verifyEmailNotificationPreference,
);

router.post(
  "/me/email-notifications",
  authenticate,
  body("enabled").isBoolean().toBoolean().withMessage("Choose whether to receive email notifications"),
  validateRequest,
  limitEmailNotificationOptIn,
  updateEmailNotificationPreference,
);

router.patch("/me", authenticate, [
  body("fullName").optional().isString().trim().isLength({ min: 2, max: 80 })
    .withMessage("Name must be 2 to 80 characters"),
  body("phone").optional({ values: "falsy" }).isString().trim().matches(/^[+()0-9 .-]{7,20}$/)
    .withMessage("Enter a valid phone number"),
  body("city").optional({ values: "falsy" }).isString().trim().isLength({ min: 1, max: 100 })
    .withMessage("City must be at most 100 characters"),
  body("dateOfBirth").optional({ values: "falsy" }).isISO8601({ strict: true, strictSeparator: true }).toDate()
    .custom((dateOfBirth) => dateOfBirth <= new Date())
    .withMessage("Enter a valid date of birth that is not in the future"),
  body("bloodGroup").optional().isIn(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"])
    .withMessage("Choose a valid blood group"),
], validateRequest, updateProfile);

module.exports = router;
