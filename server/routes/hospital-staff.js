const express = require("express");
const { body, param, query } = require("express-validator");
const {
  getHospitalDashboard,
  listHospitalRequests,
  reviewHospitalRequest,
  updateHospitalContact,
  updateHospitalRequestStatus,
} = require("../controllers/hospital-staff-controller");
const { authenticate } = require("../middleware/authenticate");
const { requireHospitalStaff } = require("../middleware/require-hospital-staff");
const { requireHospitalDocumentAccess } = require("../middleware/require-hospital-document-access");
const { uploadHospitalDocuments } = require("../middleware/hospital-document-upload");
const {
  downloadOwnHospitalDocument,
  listOwnHospitalDocuments,
  uploadOwnHospitalDocuments,
} = require("../controllers/hospital-document-controller");
const { validateRequest } = require("../middleware/validation");
const { workflowStatuses } = require("../models/BloodRequest");

const router = express.Router();
router.use(authenticate);

router.get("/documents", requireHospitalDocumentAccess, listOwnHospitalDocuments);
router.post(
  "/documents",
  requireHospitalDocumentAccess,
  [
    query("category").isIn(["registration_license", "supporting"])
      .withMessage("Choose registration_license or supporting document category"),
  ],
  validateRequest,
  uploadHospitalDocuments,
  uploadOwnHospitalDocuments,
);
router.get(
  "/documents/:documentId",
  requireHospitalDocumentAccess,
  param("documentId").isMongoId().withMessage("Document ID is invalid"),
  validateRequest,
  downloadOwnHospitalDocument,
);

router.get("/dashboard", requireHospitalStaff("requests:read"), getHospitalDashboard);

router.get(
  "/requests",
  requireHospitalStaff("requests:read"),
  [
    query("page").optional().isInt({ min: 1 }).toInt().withMessage("Page must be a positive integer"),
    query("limit").optional().isInt({ min: 1, max: 50 }).toInt().withMessage("Limit must be between 1 and 50"),
    query("status").optional().isIn(workflowStatuses).withMessage("Choose a valid request workflow status"),
    query("q").optional({ values: "falsy" }).isString().trim().isLength({ max: 80 })
      .withMessage("Search must be 80 characters or fewer"),
  ],
  validateRequest,
  listHospitalRequests,
);

router.patch(
  "/requests/:id/verification",
  requireHospitalStaff("requests:verify"),
  [
    param("id").isMongoId().withMessage("Blood request ID is invalid"),
    body("decision").isIn(["verified", "rejected"]).withMessage("Choose verified or rejected"),
    body("reason")
      .if((_value, { req }) => req.body?.decision === "rejected")
      .isString().trim().isLength({ min: 10, max: 300 })
      .withMessage("Provide a 10 to 300 character reason for rejecting this request"),
  ],
  validateRequest,
  reviewHospitalRequest,
);

router.patch(
  "/requests/:id/status",
  requireHospitalStaff("requests:update"),
  [
    param("id").isMongoId().withMessage("Blood request ID is invalid"),
    body("workflowStatus").isIn(["blood_arranged", "completed"])
      .withMessage("Choose blood arranged or completed"),
  ],
  validateRequest,
  updateHospitalRequestStatus,
);

router.patch(
  "/contact",
  requireHospitalStaff("bloodBank:update"),
  [
    body("address").optional({ values: "falsy" }).isString().trim().isLength({ max: 240 })
      .withMessage("Address must be at most 240 characters"),
    body("city").optional().isString().trim().isLength({ min: 1, max: 100 })
      .withMessage("City must be 1 to 100 characters"),
    body("state").optional({ values: "falsy" }).isString().trim().isLength({ max: 100 })
      .withMessage("State must be at most 100 characters"),
    body("contactNumber").optional({ values: "falsy" }).isString().trim().matches(/^[+()0-9 .-]{7,20}$/)
      .withMessage("Enter a valid contact number"),
    body("bloodBankAvailable").optional().isBoolean().toBoolean()
      .withMessage("Blood bank availability must be true or false"),
  ],
  validateRequest,
  updateHospitalContact,
);

module.exports = router;
