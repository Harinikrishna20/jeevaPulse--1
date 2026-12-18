const express = require("express");
const { body, param, query } = require("express-validator");
const {
  createDonationRecord,
  getDonationCertificate,
  listMyDonationRecords,
  listOrganizationDonationRecords,
  listVerifiedOrganizations,
  updateDonationVerification,
} = require("../controllers/donation-controller");
const { authenticate } = require("../middleware/authenticate");
const { authorizeRoles } = require("../middleware/authorize");
const { validateRequest } = require("../middleware/validation");

const router = express.Router();
const organizationRoles = ["hospital", "blood_bank"];

router.get(
  "/organizations",
  authenticate,
  authorizeRoles("donor"),
  query("q").optional().isString().trim().isLength({ max: 80 })
    .withMessage("Organization search must be 80 characters or fewer"),
  validateRequest,
  listVerifiedOrganizations,
);

router.get(
  "/me",
  authenticate,
  authorizeRoles("donor"),
  listMyDonationRecords,
);

router.post(
  "/",
  authenticate,
  authorizeRoles("donor"),
  [
    body("organizationId").isMongoId().withMessage("Choose a verified organization"),
    body("donationDate").isString().matches(/^\d{4}-\d{2}-\d{2}$/)
      .isISO8601({ strict: true, strictSeparator: true }).toDate()
      .custom((date) => date <= new Date())
      .withMessage("Donation date must be today or earlier"),
    body("referenceCode").optional({ values: "falsy" }).isString().trim().isLength({ max: 80 })
      .withMessage("Organization reference must be 80 characters or fewer"),
  ],
  validateRequest,
  createDonationRecord,
);

router.get(
  "/organization",
  authenticate,
  authorizeRoles(...organizationRoles),
  listOrganizationDonationRecords,
);

router.patch(
  "/:id/verification",
  authenticate,
  authorizeRoles(...organizationRoles),
  [
    param("id").isMongoId().withMessage("Donation record ID is invalid"),
    body("status").isIn(["verified", "rejected"]).withMessage("Choose verified or rejected"),
    body("rejectionReason")
      .if((_value, { req }) => req.body?.status === "rejected")
      .isString().trim().isLength({ min: 10, max: 300 })
      .withMessage("Enter a 10 to 300 character explanation for rejection"),
  ],
  validateRequest,
  updateDonationVerification,
);

router.get(
  "/:id/certificate",
  authenticate,
  authorizeRoles("donor"),
  param("id").isMongoId().withMessage("Donation record ID is invalid"),
  validateRequest,
  getDonationCertificate,
);

module.exports = router;
