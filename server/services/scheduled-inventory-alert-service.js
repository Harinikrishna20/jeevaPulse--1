const { User } = require("../models/User");
const { createUserNotifications, notifyEmailAfterAction } = require("./notification-service");
const { findInventoryAlerts, summarizeInventoryAlerts } = require("./inventory-alert-service");

function scheduledAlertEventKey(organizationId, now = new Date()) {
  return `scheduled-inventory-alert:${now.toISOString().slice(0, 10)}:${organizationId.toString()}`;
}

async function sendScheduledInventoryAlerts(now = new Date()) {
  const organizations = await User.find({
    role: { $in: ["hospital", "blood_bank"] },
    verificationStatus: "verified",
    isActive: true,
  }).select("_id").lean();

  let organizationsWithAlerts = 0;
  let notificationsCreated = 0;
  let emailWarningCount = 0;

  for (const organization of organizations) {
    const alerts = await findInventoryAlerts({ organization: organization._id }, now);
    const summary = summarizeInventoryAlerts(alerts);
    if (!summary) {
      continue;
    }

    const notifications = await createUserNotifications({
      recipientIds: [organization._id],
      type: "inventory_alert",
      title: summary.title,
      message: summary.message,
      resourceType: "inventory",
      resourceId: organization._id,
      eventKey: scheduledAlertEventKey(organization._id, now),
    });
    if (notifications.length === 0) {
      continue;
    }

    organizationsWithAlerts += 1;
    notificationsCreated += notifications.length;
    if (await notifyEmailAfterAction(notifications)) {
      emailWarningCount += 1;
    }
  }

  return {
    organizationsChecked: organizations.length,
    organizationsWithAlerts,
    notificationsCreated,
    emailWarningCount,
  };
}

module.exports = { scheduledAlertEventKey, sendScheduledInventoryAlerts };
