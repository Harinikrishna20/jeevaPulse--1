const express = require("express");
const { body } = require("express-validator");
const {
  getMyProfile,
  getMyResponses,
  updateMyProfile,
} = require("../controllers/donor-controller");
const { authenticate } = require("../middleware/authenticate");
const { authorizeRoles } = require("../middleware/authorize");
const { validateRequest } = require("../middleware/validation");

const router = express.Router();

router.use(authenticate, authorizeRoles("donor"));

router.get("/me/responses", getMyResponses);
router.get("/me", getMyProfile);
router.patch("/me", [
  body("availability").optional().isIn(["available", "unavailable", "paused"])
    .withMessage("Choose a valid availability status"),
  body("shareContactOnResponse").optional().isBoolean().toBoolean()
    .withMessage("Contact-sharing consent must be true or false"),
  body("lastDonationAt").optional({ values: "falsy" }).isISO8601().toDate()
    .withMessage("Enter a valid last donation date"),
], validateRequest, updateMyProfile);

module.exports = router;
