const express = require("express");
const rateLimit = require("express-rate-limit");
const { body, param, query } = require("express-validator");
const { getHospital, searchHospitals, submitHospital } = require("../controllers/hospital-controller");
const { authenticate } = require("../middleware/authenticate");
const { authorizeRoles } = require("../middleware/authorize");
const { validateRequest } = require("../middleware/validation");

const router = express.Router();
const hospitalSubmissionLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});

router.get(
  "/",
  [
    query("q").optional().isString().trim().isLength({ max: 80 })
      .withMessage("Hospital search must be 80 characters or fewer"),
    query("limit").optional().isInt({ min: 1, max: 20 }).toInt()
      .withMessage("Limit must be between 1 and 20"),
  ],
  validateRequest,
  searchHospitals,
);

router.post(
  "/submissions",
  authenticate,
  authorizeRoles("user", "donor", "requester"),
  hospitalSubmissionLimiter,
  [
    body("hospitalName").isString().trim().isLength({ min: 2, max: 120 })
      .withMessage("Hospital name must be 2 to 120 characters"),
    body("address").isString().trim().isLength({ min: 2, max: 240 })
      .withMessage("Hospital address must be 2 to 240 characters"),
    body("city").isString().trim().isLength({ min: 1, max: 100 })
      .withMessage("City is required"),
    body("state").optional({ values: "falsy" }).isString().trim().isLength({ max: 100 })
      .withMessage("State must be at most 100 characters"),
    body("contactNumber").isString().trim().matches(/^[+()0-9 .-]{7,20}$/)
      .withMessage("Enter a valid hospital contact number"),
    body("bloodBankAvailable").optional().isBoolean().toBoolean()
      .withMessage("Blood bank availability must be true or false"),
  ],
  validateRequest,
  submitHospital,
);

router.get(
  "/:id",
  param("id").isMongoId().withMessage("Hospital ID is invalid"),
  validateRequest,
  getHospital,
);

module.exports = router;
