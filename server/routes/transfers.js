const express = require("express");
const { body, header, param, query } = require("express-validator");
const {
  cancelTransfer,
  createTransfer,
  confirmTransferReturn,
  decideTransfer,
  listOrganizations,
  listTransfers,
} = require("../controllers/transfer-controller");
const { authenticate } = require("../middleware/authenticate");
const { authorizeRoles } = require("../middleware/authorize");
const { validateRequest } = require("../middleware/validation");

const router = express.Router();
const organizationRoles = ["hospital", "blood_bank"];

const optionalNote = body("note").optional()
  .isString().trim().isLength({ max: 300 })
  .withMessage("Transfer note must be 300 characters or fewer");

router.get(
  "/organizations",
  authenticate,
  authorizeRoles(...organizationRoles),
  [query("search").optional().isString().trim().isLength({ min: 2, max: 80 })],
  validateRequest,
  listOrganizations,
);

router.get(
  "/",
  authenticate,
  authorizeRoles(...organizationRoles),
  [
    query("direction").optional().isIn(["incoming", "outgoing"]),
    query("page").optional().isInt({ min: 1 }).toInt(),
    query("limit").optional().isInt({ min: 1, max: 100 }).toInt(),
  ],
  validateRequest,
  listTransfers,
);

router.post(
  "/",
  authenticate,
  authorizeRoles(...organizationRoles),
  [
    header("Idempotency-Key").isUUID().withMessage("A unique Idempotency-Key UUID is required"),
    body("inventoryItemId").isMongoId().withMessage("Choose an inventory batch"),
    body("destinationOrganizationId").isMongoId().withMessage("Choose a verified destination organization"),
    body("quantity").isInt({ min: 1, max: 10000 }).toInt().withMessage("Quantity must be between 1 and 10000"),
    optionalNote,
  ],
  validateRequest,
  createTransfer,
);

router.patch(
  "/:id/decision",
  authenticate,
  authorizeRoles(...organizationRoles),
  [
    param("id").isMongoId().withMessage("Transfer ID is invalid"),
    body("decision").isIn(["accept", "reject"]).withMessage("Choose accept or reject"),
    optionalNote,
  ],
  validateRequest,
  decideTransfer,
);

router.patch(
  "/:id/cancel",
  authenticate,
  authorizeRoles(...organizationRoles),
  [
    param("id").isMongoId().withMessage("Transfer ID is invalid"),
    optionalNote,
  ],
  validateRequest,
  cancelTransfer,
);

router.patch(
  "/:id/return",
  authenticate,
  authorizeRoles(...organizationRoles),
  [
    param("id").isMongoId().withMessage("Transfer ID is invalid"),
    optionalNote,
  ],
  validateRequest,
  confirmTransferReturn,
);

module.exports = router;
