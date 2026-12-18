const { Notification } = require("../models/Notification");
const AppError = require("../utils/app-error");

function serializeNotification(notification) {
  return {
    id: notification._id,
    type: notification.type,
    actorName: notification.actor?.fullName || null,
    title: notification.title,
    message: notification.message,
    resourceType: notification.resourceType,
    resourceId: notification.resourceId,
    readAt: notification.readAt,
    createdAt: notification.createdAt,
    isDemo: Boolean(notification.isDemo),
  };
}

async function listNotifications(request, response) {
  const page = Number(request.query.page) || 1;
  const limit = Number(request.query.limit) || 20;
  const filter = { recipient: request.user._id, isDemo: { $ne: true } };
  if (request.query.unreadOnly) {
    filter.readAt = null;
  }

  const [notifications, totalItems, unreadCount] = await Promise.all([
    Notification.find(filter)
      .populate("actor", "fullName")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ recipient: request.user._id, readAt: null }),
  ]);

  return response.json({
    items: notifications.map(serializeNotification),
    unreadCount,
    pagination: { page, limit, totalItems, totalPages: Math.ceil(totalItems / limit) },
  });
}

async function getUnreadCount(request, response) {
  const unreadCount = await Notification.countDocuments({
    recipient: request.user._id,
    readAt: null,
    isDemo: { $ne: true },
  });
  return response.json({ unreadCount });
}

async function markNotificationRead(request, response) {
  const notification = await Notification.findOneAndUpdate(
    { _id: request.params.id, recipient: request.user._id, readAt: null },
    { $set: { readAt: new Date() } },
    { new: true },
  );
  if (notification) {
    return response.json({ notification: serializeNotification(notification) });
  }

  const existing = await Notification.findOne({
    _id: request.params.id,
    recipient: request.user._id,
  }).lean();
  if (!existing) {
    throw new AppError(404, "Notification not found");
  }
  return response.json({ notification: serializeNotification(existing) });
}

async function markAllNotificationsRead(request, response) {
  const result = await Notification.updateMany(
    { recipient: request.user._id, readAt: null, isDemo: { $ne: true } },
    { $set: { readAt: new Date() } },
  );
  return response.json({ updatedCount: result.modifiedCount });
}

module.exports = {
  getUnreadCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
};
