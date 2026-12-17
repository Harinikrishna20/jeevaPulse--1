const express = require("express");
const { getMyVolunteerResponses } = require("../controllers/volunteer-controller");
const { authenticate } = require("../middleware/authenticate");
const { authorizeRoles } = require("../middleware/authorize");

const router = express.Router();

router.get(
  "/me/responses",
  authenticate,
  authorizeRoles("volunteer"),
  getMyVolunteerResponses,
);

module.exports = router;
