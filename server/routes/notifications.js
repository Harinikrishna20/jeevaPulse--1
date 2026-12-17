const express = require("express");
const { param, query } = require("express-validator");
const {
  getUnreadCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} = require("../controllers/notification-controller");
const { authenticate } = require("../middleware/authenticate");
const { validateRequest } = require("../middleware/validation");

const router = express.Router();

router.get(
  "/unread-count",
  authenticate,
  getUnreadCount,
);

router.get(
  "/",
  authenticate,
  [
    query("page").optional().isInt({ min: 1 }).toInt().withMessage("Page must be a positive integer"),
    query("limit").optional().isInt({ min: 1, max: 50 }).toInt().withMessage("Limit must be between 1 and 50"),
    query("unreadOnly").optional().isBoolean().toBoolean().withMessage("Unread filter must be true or false"),
  ],
  validateRequest,
  listNotifications,
);

router.patch(
  "/read-all",
  authenticate,
  markAllNotificationsRead,
);

router.patch(
  "/:id/read",
  authenticate,
  param("id").isMongoId().withMessage("Notification ID is invalid"),
  validateRequest,
  markNotificationRead,
);

module.exports = router;
