const { Notification } = require("../models/Notification");
const { User } = require("../models/User");
const emailService = require("./email-service");

function notificationId(value) {
  return value?._id?.toString() || value?.toString();
}

async function createUserNotifications({
  recipientIds,
  actorId,
  type,
  title,
  message,
  resourceType,
  resourceId,
  eventKey,
  session,
}) {
  const actor = notificationId(actorId);
  const recipients = [...new Set(recipientIds.map(notificationId))]
    .filter((recipientId) => recipientId && recipientId !== actor);

  const outcomes = await Promise.all(recipients.map((recipientId) => {
    const dedupeKey = `${eventKey}:${recipientId}`;
    const options = {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true,
      includeResultMetadata: true,
    };
    if (session) {
      options.session = session;
    }

    return Notification.findOneAndUpdate(
      { recipient: recipientId, dedupeKey },
      {
        $setOnInsert: {
          recipient: recipientId,
          actor: actor || null,
          type,
          title,
          message,
          resourceType,
          resourceId,
          dedupeKey,
        },
      },
      options,
    );
  }));
  return outcomes
    .filter((outcome) => outcome?.lastErrorObject?.upserted && outcome.value)
    .map((outcome) => outcome.value);
}

function flattenNotifications(notifications) {
  if (!Array.isArray(notifications)) {
    return notifications ? [notifications] : [];
  }
  return notifications.flat(Infinity).filter(Boolean);
}

async function sendNotificationEmails(notifications) {
  const items = flattenNotifications(notifications);
  const recipientIds = [...new Set(items.map((item) => notificationId(item.recipient)).filter(Boolean))];
  if (recipientIds.length === 0) {
    return;
  }

  const users = await User.find({
    _id: { $in: recipientIds },
    isActive: true,
    emailNotificationsEnabled: true,
    emailNotificationsVerifiedAt: { $ne: null },
  }).select("email fullName").lean();
  const usersById = new Map(users.map((user) => [notificationId(user._id), user]));
  await Promise.all(items.map((item) => {
    const user = usersById.get(notificationId(item.recipient));
    return user ? emailService.sendNotificationEmail(user, item) : null;
  }));
}

function emailDeliveryWarning(error) {
  console.error("In-app notification was saved, but email delivery failed:", error);
  return "In-app notification was saved, but one or more opted-in email alerts could not be delivered.";
}

async function notifyAfterAction(operation) {
  let notifications;
  try {
    notifications = await operation();
  } catch (error) {
    console.error("Primary action succeeded, but in-app notification persistence failed:", error);
    return "The action was saved, but some in-app notifications could not be saved.";
  }

  try {
    await sendNotificationEmails(notifications);
    return null;
  } catch (error) {
    return emailDeliveryWarning(error);
  }
}

async function notifyEmailAfterAction(notifications) {
  try {
    await sendNotificationEmails(notifications);
    return null;
  } catch (error) {
    return emailDeliveryWarning(error);
  }
}

async function notifyActiveAdminsOfEmergency({
  actorId,
  title,
  message,
  resourceId,
  eventKey,
}) {
  const adminIds = await User.distinct("_id", { role: "admin", isActive: true });
  return createUserNotifications({
    recipientIds: adminIds,
    actorId,
    type: "emergency_attention",
    title,
    message,
    resourceType: "blood_request",
    resourceId,
    eventKey,
  });
}

module.exports = {
  createUserNotifications,
  notifyEmailAfterAction,
  notifyActiveAdminsOfEmergency,
  notifyAfterAction,
};
