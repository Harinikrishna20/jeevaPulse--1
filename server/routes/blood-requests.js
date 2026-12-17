const express = require("express");
const { body, param, query } = require("express-validator");
const {
  createBloodRequest,
  getBloodRequest,
  listBloodRequests,
  updateRequestPriority,
  updateRequestStatus,
} = require("../controllers/blood-request-controller");
const { createResponse, withdrawResponse } = require("../controllers/donor-controller");
const {
  createVolunteerResponse,
  updateVolunteerContactShare,
  withdrawVolunteerResponse,
} = require("../controllers/volunteer-controller");
const { authenticate } = require("../middleware/authenticate");
const { authorizeRoles } = require("../middleware/authorize");
const { validateRequest } = require("../middleware/validation");
const { components, priorities, statuses } = require("../models/BloodRequest");
const { bloodGroups } = require("../models/User");

const router = express.Router();

const requestFilters = [
  query("page").optional().isInt({ min: 1 }).toInt().withMessage("Page must be a positive integer"),
  query("limit").optional().isInt({ min: 1, max: 50 }).toInt().withMessage("Limit must be between 1 and 50"),
  query("bloodGroup").optional().isIn(bloodGroups).withMessage("Choose a valid blood group"),
  query("component").optional().isIn(components).withMessage("Choose a valid blood component"),
  query("priority").optional().isIn(priorities).withMessage("Choose a valid priority"),
  query("status").optional().isIn(statuses).withMessage("Choose a valid request status"),
  query("city").optional({ values: "falsy" }).isString().trim().isLength({ max: 100 })
    .withMessage("City filter must be at most 100 characters"),
  query("hospitalName").optional({ values: "falsy" }).isString().trim().isLength({ max: 120 })
    .withMessage("Hospital or organization filter must be at most 120 characters"),
];

const createRequestFields = [
  body("bloodGroup").isIn(bloodGroups).withMessage("Choose the blood group provided by a healthcare professional"),
  body("component").isIn(components).withMessage("Choose a valid blood component"),
  body("quantity").isInt({ min: 1, max: 1000 }).toInt().withMessage("Quantity must be between 1 and 1000 units"),
  body("priority").optional().isIn(priorities).withMessage("Choose a valid priority"),
  body("priorityReason")
    .if((value, { req }) => ["urgent", "emergency"].includes(req.body?.priority))
    .isString().trim().isLength({ min: 10, max: 300 })
    .withMessage("Enter a priority reason of 10 to 300 characters"),
  body("city").isString().trim().isLength({ min: 1, max: 100 }).withMessage("City is required"),
  body("hospitalName").optional({ values: "falsy" }).isString().trim().isLength({ max: 120 })
    .withMessage("Hospital name must be at most 120 characters"),
  body("patientReference").optional({ values: "falsy" }).isString().trim().isLength({ max: 80 })
    .withMessage("Patient reference must be at most 80 characters"),
  body("requiredBy").optional({ values: "falsy" }).isISO8601().toDate()
    .custom((date) => date > new Date()).withMessage("Required-by time must be in the future"),
  body("notes").optional({ values: "falsy" }).isString().trim().isLength({ max: 500 })
    .withMessage("Notes must be at most 500 characters"),
];

router.get(
  "/",
  authenticate,
  authorizeRoles("donor", "volunteer", "requester", "hospital", "admin"),
  requestFilters,
  validateRequest,
  listBloodRequests,
);

router.post(
  "/",
  authenticate,
  authorizeRoles("requester", "hospital"),
  createRequestFields,
  validateRequest,
  createBloodRequest,
);

router.get(
  "/:id",
  authenticate,
  authorizeRoles("donor", "volunteer", "requester", "hospital", "admin"),
  param("id").isMongoId().withMessage("Blood request ID is invalid"),
  validateRequest,
  getBloodRequest,
);

router.patch(
  "/:id/status",
  authenticate,
  authorizeRoles("requester", "hospital", "admin"),
  [
    param("id").isMongoId().withMessage("Blood request ID is invalid"),
    body("status").isIn(["in_progress", "fulfilled", "cancelled"])
      .withMessage("Choose a valid next status"),
    body("note").optional({ values: "falsy" }).isString().trim().isLength({ max: 300 })
      .withMessage("Status note must be at most 300 characters"),
  ],
  validateRequest,
  updateRequestStatus,
);

router.patch(
  "/:id/priority",
  authenticate,
  authorizeRoles("requester", "hospital", "admin"),
  [
    param("id").isMongoId().withMessage("Blood request ID is invalid"),
    body("priority").isIn(["urgent", "emergency"]).withMessage("Choose a higher priority"),
    body("reason").isString().trim().isLength({ min: 10, max: 300 })
      .withMessage("Enter an escalation reason of 10 to 300 characters"),
  ],
  validateRequest,
  updateRequestPriority,
);

router.post(
  "/:id/responses",
  authenticate,
  authorizeRoles("donor"),
  param("id").isMongoId().withMessage("Blood request ID is invalid"),
  validateRequest,
  createResponse,
);

router.delete(
  "/:id/responses/me",
  authenticate,
  authorizeRoles("donor"),
  param("id").isMongoId().withMessage("Blood request ID is invalid"),
  validateRequest,
  withdrawResponse,
);

router.post(
  "/:id/volunteer-responses",
  authenticate,
  authorizeRoles("volunteer"),
  [
    param("id").isMongoId().withMessage("Blood request ID is invalid"),
    body("sharePhone").optional().isBoolean().toBoolean()
      .withMessage("Choose whether to share your phone number"),
  ],
  validateRequest,
  createVolunteerResponse,
);

router.patch(
  "/:id/volunteer-responses/me",
  authenticate,
  authorizeRoles("volunteer"),
  [
    param("id").isMongoId().withMessage("Blood request ID is invalid"),
    body("sharePhone").isBoolean().toBoolean().withMessage("Choose whether to share your phone number"),
  ],
  validateRequest,
  updateVolunteerContactShare,
);

router.delete(
  "/:id/volunteer-responses/me",
  authenticate,
  authorizeRoles("volunteer"),
  param("id").isMongoId().withMessage("Blood request ID is invalid"),
  validateRequest,
  withdrawVolunteerResponse,
);

module.exports = router;
