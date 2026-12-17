const express = require("express");
const { body, param, query } = require("express-validator");
const {
  listAdminAuditEvents,
  listOrganizations,
  updateOrganizationVerification,
} = require("../controllers/admin-controller");
const { getDemandForecast } = require("../controllers/admin-forecast-controller");
const { getAnalytics } = require("../controllers/admin-analytics-controller");
const {
  clearDemoData,
  generateDemoData,
  getDemoDataSummary,
} = require("../controllers/demo-data-controller");
const { auditActions } = require("../models/AdminAuditEvent");
const { authenticate } = require("../middleware/authenticate");
const { authorizeRoles } = require("../middleware/authorize");
const { validateRequest } = require("../middleware/validation");

const router = express.Router();

router.get(
  "/analytics",
  authenticate,
  authorizeRoles("admin"),
  [
    query("period").optional().isIn(["today", "7d", "30d", "custom"])
      .withMessage("Choose today, 7d, 30d, or custom"),
    query("scope").optional().isIn(["all", "real", "demo"])
      .withMessage("Choose all, real, or demo data"),
    query("startDate").optional().matches(/^\d{4}-\d{2}-\d{2}$/)
      .withMessage("startDate must use YYYY-MM-DD format"),
    query("endDate").optional().matches(/^\d{4}-\d{2}-\d{2}$/)
      .withMessage("endDate must use YYYY-MM-DD format"),
  ],
  validateRequest,
  getAnalytics,
);

router.get(
  "/demo-data",
  authenticate,
  authorizeRoles("admin"),
  getDemoDataSummary,
);
router.post(
  "/demo-data/generate",
  authenticate,
  authorizeRoles("admin"),
  generateDemoData,
);
router.delete(
  "/demo-data",
  authenticate,
  authorizeRoles("admin"),
  clearDemoData,
);

router.get(
  "/audit-log",
  authenticate,
  authorizeRoles("admin"),
  [
    query("action").optional().isIn(auditActions)
      .withMessage("Choose a valid administrator audit action"),
    query("page").optional().isInt({ min: 1 }).toInt()
      .withMessage("Page must be a positive integer"),
    query("limit").optional().isInt({ min: 1, max: 50 }).toInt()
      .withMessage("Limit must be between 1 and 50"),
  ],
  validateRequest,
  listAdminAuditEvents,
);

router.get(
  "/demand-forecast",
  authenticate,
  authorizeRoles("admin"),
  getDemandForecast,
);

router.get(
  "/organizations",
  authenticate,
  authorizeRoles("admin"),
  [
    query("status").optional().isIn(["pending", "verified", "rejected"])
      .withMessage("Choose a valid organization verification status"),
    query("page").optional().isInt({ min: 1 }).toInt()
      .withMessage("Page must be a positive integer"),
    query("limit").optional().isInt({ min: 1, max: 50 }).toInt()
      .withMessage("Limit must be between 1 and 50"),
  ],
  validateRequest,
  listOrganizations,
);

router.patch(
  "/organizations/:id/verification",
  authenticate,
  authorizeRoles("admin"),
  [
    param("id").isMongoId().withMessage("Organization ID is invalid"),
    body("verificationStatus").isIn(["verified", "rejected"])
      .withMessage("Choose verified or rejected"),
  ],
  validateRequest,
  updateOrganizationVerification,
);

module.exports = router;
