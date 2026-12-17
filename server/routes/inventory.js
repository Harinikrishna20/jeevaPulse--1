const express = require("express");
const { body, header, param, query } = require("express-validator");
const {
  createInventoryBatch,
  exportInventoryCsv,
  getInventoryAlerts,
  importInventoryCsv,
  listInventory,
  listInventoryTransactions,
  previewInventoryImport,
  recordInventoryTransaction,
} = require("../controllers/inventory-controller");
const { authenticate } = require("../middleware/authenticate");
const { authorizeRoles } = require("../middleware/authorize");
const { validateRequest } = require("../middleware/validation");
const { components } = require("../models/BloodRequest");
const { bloodGroups } = require("../models/User");

const router = express.Router();
const organizationRoles = ["hospital", "blood_bank"];
const readableRoles = [...organizationRoles, "admin"];
const inventoryCsvBodyParser = express.text({ type: "text/csv", limit: "256kb" });

const filterValidators = [
  query("bloodGroup").optional().isIn(bloodGroups).withMessage("Choose a valid blood group"),
  query("component").optional().isIn(components).withMessage("Choose a valid blood component"),
  query("organizationId").optional().isMongoId().withMessage("Organization ID is invalid"),
];
const listValidators = [
  query("page").optional().isInt({ min: 1 }).toInt().withMessage("Page must be a positive integer"),
  query("limit").optional().isInt({ min: 1, max: 100 }).toInt().withMessage("Limit must be between 1 and 100"),
  ...filterValidators,
];

router.get("/", authenticate, authorizeRoles(...readableRoles), listValidators, validateRequest, listInventory);
router.get("/alerts", authenticate, authorizeRoles(...readableRoles), listValidators, validateRequest, getInventoryAlerts);
router.get(
  "/export",
  authenticate,
  authorizeRoles(...readableRoles),
  filterValidators,
  validateRequest,
  exportInventoryCsv,
);
router.post(
  "/import/preview",
  authenticate,
  authorizeRoles(...organizationRoles),
  inventoryCsvBodyParser,
  previewInventoryImport,
);
router.post(
  "/import",
  authenticate,
  authorizeRoles(...organizationRoles),
  inventoryCsvBodyParser,
  importInventoryCsv,
);

router.post("/", authenticate, authorizeRoles(...organizationRoles), [
  body("batchId").isString().trim().isLength({ min: 2, max: 80 }).withMessage("Batch ID must be 2 to 80 characters"),
  body("bloodGroup").isIn(bloodGroups).withMessage("Choose a valid blood group"),
  body("component").isIn(components).withMessage("Choose a valid blood component"),
  body("collectionDate").isISO8601().toDate().withMessage("Enter a valid collection date"),
  body("expiryDate").isISO8601().toDate().withMessage("Enter a valid expiry date"),
  body("quantity").isInt({ min: 1, max: 10000 }).toInt().withMessage("Units must be between 1 and 10000"),
], validateRequest, createInventoryBatch);

router.get(
  "/:id/transactions",
  authenticate,
  authorizeRoles(...readableRoles),
  [
    param("id").isMongoId().withMessage("Inventory batch ID is invalid"),
    ...listValidators.slice(0, 2),
  ],
  validateRequest,
  listInventoryTransactions,
);

router.post(
  "/:id/transactions",
  authenticate,
  authorizeRoles(...organizationRoles),
  [
    param("id").isMongoId().withMessage("Inventory batch ID is invalid"),
    header("Idempotency-Key").isUUID().withMessage("A unique Idempotency-Key UUID is required"),
    body("type").isIn(["reserve", "release", "issue", "dispose"]).withMessage("Choose a valid inventory action"),
    body("quantity").isInt({ min: 1, max: 10000 }).toInt().withMessage("Quantity must be between 1 and 10000"),
    body("requestId").if((value, { req }) => ["reserve", "release", "issue"].includes(req.body?.type))
      .isMongoId().withMessage("Select a valid request ID for this stock action"),
    body("reason").if((value, { req }) => req.body?.type === "dispose")
      .isString().trim().isLength({ min: 5, max: 300 })
      .withMessage("Enter a disposal reason of 5 to 300 characters"),
  ],
  validateRequest,
  recordInventoryTransaction,
);

module.exports = router;
