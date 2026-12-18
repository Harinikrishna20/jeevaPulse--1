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
const {
  createHospitalAccount,
  listAdminUsers,
  listHospitalAccounts,
  updateHospitalAccount,
} = require("../controllers/admin-account-controller");
const {
  assignHospitalStaff,
  decideHospitalVerification,
  listAdminHospitals,
  listHospitalStaff,
  updateHospitalVerification: updateHospitalDirectoryVerification,
} = require("../controllers/admin-hospital-controller");
const {
  downloadAdminHospitalDocument,
  listAdminHospitalDocuments,
  uploadAdminHospitalDocuments,
} = require("../controllers/hospital-document-controller");
const { uploadHospitalDocuments } = require("../middleware/hospital-document-upload");
const {
  assignAdminBloodRequestHospital,
  reviewAdminBloodRequest,
} = require("../controllers/hospital-staff-controller");
const { permissions: hospitalPermissions } = require("../models/HospitalStaff");
const { auditActions } = require("../models/AdminAuditEvent");
const {
  chatWithAI,
  getAIBloodRequestReviews,
  getAIHistory,
  getAIHospitalReviews,
  getAIInsights,
  getAIOverview,
  getAIRiskAlerts,
  runBloodRequestAIAnalysis,
  runHospitalAIAnalysis,
} = require("../controllers/admin-ai-controller");
const { authenticate } = require("../middleware/authenticate");
const { authorizeRoles } = require("../middleware/authorize");
const { validateRequest } = require("../middleware/validation");

const router = express.Router();

router.get("/ai/overview", authenticate, authorizeRoles("admin"), getAIOverview);
router.get("/ai/hospitals", authenticate, authorizeRoles("admin"), getAIHospitalReviews);
router.get("/ai/blood-requests", authenticate, authorizeRoles("admin"), getAIBloodRequestReviews);
router.get("/ai/risks", authenticate, authorizeRoles("admin"), getAIRiskAlerts);
router.get("/ai/insights", authenticate, authorizeRoles("admin"), getAIInsights);
router.get("/ai/history", authenticate, authorizeRoles("admin"), getAIHistory);
router.post(
  "/ai/hospitals/:hospitalId/analyze",
  authenticate,
  authorizeRoles("admin"),
  param("hospitalId").isMongoId().withMessage("Hospital ID is invalid"),
  validateRequest,
  runHospitalAIAnalysis,
);
router.post(
  "/ai/blood-requests/:requestId/analyze",
  authenticate,
  authorizeRoles("admin"),
  param("requestId").isMongoId().withMessage("Blood request ID is invalid"),
  validateRequest,
  runBloodRequestAIAnalysis,
);
router.post(
  "/ai/chat",
  authenticate,
  authorizeRoles("admin"),
  body("question").isString().trim().isLength({ min: 2, max: 400 })
    .withMessage("Question must be 2 to 400 characters"),
  validateRequest,
  chatWithAI,
);

router.get(
  "/users",
  authenticate,
  authorizeRoles("admin"),
  [
    query("q").optional({ values: "falsy" }).isString().trim().isLength({ max: 80 })
      .withMessage("Search must be 80 characters or fewer"),
    query("status").optional().isIn(["active", "inactive"])
      .withMessage("Choose active or inactive status"),
    query("page").optional().isInt({ min: 1 }).toInt()
      .withMessage("Page must be a positive integer"),
    query("limit").optional().isInt({ min: 1, max: 50 }).toInt()
      .withMessage("Limit must be between 1 and 50"),
  ],
  validateRequest,
  listAdminUsers,
);

router.get(
  "/hospital-accounts",
  authenticate,
  authorizeRoles("admin"),
  listHospitalAccounts,
);

router.post(
  "/hospital-accounts",
  authenticate,
  authorizeRoles("admin"),
  [
    body("hospitalName").isString().trim().isLength({ min: 2, max: 120 })
      .withMessage("Hospital name must be 2 to 120 characters"),
    body("email").trim().toLowerCase().isEmail().withMessage("Enter a valid hospital email address"),
    body("phone").isString().trim().matches(/^[+()0-9 .-]{7,20}$/)
      .withMessage("Enter a valid hospital phone number"),
    body("address").isString().trim().isLength({ min: 3, max: 240 })
      .withMessage("Address must be 3 to 240 characters"),
    body("city").isString().trim().isLength({ min: 2, max: 100 })
      .withMessage("City must be 2 to 100 characters"),
    body("registrationNumber").optional({ values: "falsy" }).isString().trim().isLength({ max: 120 })
      .withMessage("Registration number must be at most 120 characters"),
    body("password").isString().isLength({ min: 12 })
      .custom((password) => Buffer.byteLength(password, "utf8") <= 72)
      .withMessage("Password must be at least 12 characters and no more than 72 bytes"),
  ],
  validateRequest,
  createHospitalAccount,
);

router.patch(
  "/hospital-accounts/:id",
  authenticate,
  authorizeRoles("admin"),
  [
    param("id").isMongoId().withMessage("Hospital account ID is invalid"),
    body("hospitalName").optional().isString().trim().isLength({ min: 2, max: 120 })
      .withMessage("Hospital name must be 2 to 120 characters"),
    body("email").optional().trim().toLowerCase().isEmail().withMessage("Enter a valid email address"),
    body("phone").optional({ values: "falsy" }).isString().trim().matches(/^[+()0-9 .-]{7,20}$/)
      .withMessage("Enter a valid hospital phone number"),
    body("address").optional({ values: "falsy" }).isString().trim().isLength({ max: 240 })
      .withMessage("Address must be at most 240 characters"),
    body("city").optional().isString().trim().isLength({ min: 2, max: 100 })
      .withMessage("City must be 2 to 100 characters"),
    body("registrationNumber").optional({ values: "falsy" }).isString().trim().isLength({ max: 120 })
      .withMessage("Registration number must be at most 120 characters"),
    body("password").optional({ values: "falsy" }).isString().isLength({ min: 12 })
      .custom((password) => Buffer.byteLength(password, "utf8") <= 72)
      .withMessage("Password must be at least 12 characters and no more than 72 bytes"),
    body("isActive").optional().isBoolean().toBoolean()
      .withMessage("Choose whether the hospital account is active"),
  ],
  validateRequest,
  updateHospitalAccount,
);

router.get(
  "/hospitals",
  authenticate,
  authorizeRoles("admin"),
  [
    query("status").optional().isIn(["pending", "verified", "rejected"])
      .withMessage("Choose a valid hospital verification status"),
    query("q").optional({ values: "falsy" }).isString().trim().isLength({ max: 80 })
      .withMessage("Search must be 80 characters or fewer"),
    query("page").optional().isInt({ min: 1 }).toInt().withMessage("Page must be a positive integer"),
    query("limit").optional().isInt({ min: 1, max: 50 }).toInt()
      .withMessage("Limit must be between 1 and 50"),
  ],
  validateRequest,
  listAdminHospitals,
);

router.post(
  "/hospitals/:hospitalId/documents",
  authenticate,
  authorizeRoles("admin"),
  [
    param("hospitalId").isMongoId().withMessage("Hospital ID is invalid"),
    query("category").isIn(["registration_license", "supporting"])
      .withMessage("Choose registration_license or supporting document category"),
  ],
  validateRequest,
  uploadHospitalDocuments,
  uploadAdminHospitalDocuments,
);
router.get(
  "/hospitals/:hospitalId/documents",
  authenticate,
  authorizeRoles("admin"),
  param("hospitalId").isMongoId().withMessage("Hospital ID is invalid"),
  validateRequest,
  listAdminHospitalDocuments,
);
router.get(
  "/hospitals/:hospitalId/documents/:documentId",
  authenticate,
  authorizeRoles("admin"),
  [
    param("hospitalId").isMongoId().withMessage("Hospital ID is invalid"),
    param("documentId").isMongoId().withMessage("Document ID is invalid"),
  ],
  validateRequest,
  downloadAdminHospitalDocument,
);

router.patch(
  "/hospitals/:id/verification",
  authenticate,
  authorizeRoles("admin"),
  [
    param("id").isMongoId().withMessage("Hospital ID is invalid"),
    body("verificationStatus").isIn(["verified", "rejected"])
      .withMessage("Choose verified or rejected"),
    body("reason")
      .if((_value, { req }) => req.body?.verificationStatus === "rejected")
      .isString().trim().isLength({ min: 10, max: 500 })
      .withMessage("Provide a 10 to 500 character rejection reason"),
  ],
  validateRequest,
  updateHospitalDirectoryVerification,
);

router.patch(
  "/hospitals/:id/decision",
  authenticate,
  authorizeRoles("admin"),
  [
    param("id").isMongoId().withMessage("Hospital ID is invalid"),
    body("decision").isIn(["approve", "reject", "request_documents"])
      .withMessage("Choose approve, reject, or request_documents"),
    body("reason")
      .if((_value, { req }) => req.body?.decision !== "approve")
      .isString().trim().isLength({ min: 10, max: 500 })
      .withMessage("Provide a 10 to 500 character reason"),
  ],
  validateRequest,
  decideHospitalVerification,
);

router.get(
  "/hospitals/:id/staff",
  authenticate,
  authorizeRoles("admin"),
  param("id").isMongoId().withMessage("Hospital ID is invalid"),
  validateRequest,
  listHospitalStaff,
);

router.post(
  "/hospitals/:id/staff",
  authenticate,
  authorizeRoles("admin"),
  [
    param("id").isMongoId().withMessage("Hospital ID is invalid"),
    body("email").isEmail().normalizeEmail().withMessage("Enter the staff account email"),
    body("permissions").optional().isArray({ min: 1, max: hospitalPermissions.length })
      .withMessage("Choose at least one valid hospital permission"),
    body("permissions.*").optional().isIn(hospitalPermissions)
      .withMessage("Choose a supported hospital permission"),
  ],
  validateRequest,
  assignHospitalStaff,
);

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

router.patch(
  "/blood-requests/:id/hospital",
  authenticate,
  authorizeRoles("admin"),
  [
    param("id").isMongoId().withMessage("Blood request ID is invalid"),
    body("hospitalId").isMongoId().withMessage("Choose a valid hospital record"),
  ],
  validateRequest,
  assignAdminBloodRequestHospital,
);

router.patch(
  "/blood-requests/:id/verification",
  authenticate,
  authorizeRoles("admin"),
  [
    param("id").isMongoId().withMessage("Blood request ID is invalid"),
    body("decision").isIn(["verified", "rejected"]).withMessage("Choose verified or rejected"),
    body("reason")
      .if((_value, { req }) => req.body?.decision === "rejected")
      .isString().trim().isLength({ min: 10, max: 300 })
      .withMessage("Provide a 10 to 300 character reason for rejecting this request"),
  ],
  validateRequest,
  reviewAdminBloodRequest,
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
