const express = require("express");
const rateLimit = require("express-rate-limit");
const { getPublicSummary } = require("../controllers/public-summary-controller");

const router = express.Router();
const summaryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});

router.get("/summary", summaryLimiter, getPublicSummary);

module.exports = router;
