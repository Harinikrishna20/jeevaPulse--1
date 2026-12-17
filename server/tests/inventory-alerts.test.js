const assert = require("node:assert/strict");
const test = require("node:test");
const { BloodInventory } = require("../models/BloodInventory");
const { Notification } = require("../models/Notification");
const { User } = require("../models/User");
const { summarizeInventoryAlerts } = require("../services/inventory-alert-service");
const {
  scheduledAlertEventKey,
  sendScheduledInventoryAlerts,
} = require("../services/scheduled-inventory-alert-service");

test("daily inventory alert summary reports category counts without batch details", () => {
  const summary = summarizeInventoryAlerts({
    nearExpiry: [{ batchId: "private-batch-1" }],
    expired: [{ batchId: "private-batch-2" }, { batchId: "private-batch-3" }],
    lowStock: [{ bloodGroup: "O+" }, { bloodGroup: "A-" }],
  });

  assert.deepEqual(summary, {
    title: "Inventory needs attention",
    message: "1 batch near expiry, 2 expired batches, 2 low-stock groups. Review your inventory dashboard.",
  });
  assert.doesNotMatch(summary.message, /private-batch/i);
});

test("inventory alert summary is omitted when no alert conditions are present", () => {
  assert.equal(summarizeInventoryAlerts({ nearExpiry: [], expired: [], lowStock: [] }), null);
});

test("inventory alert event keys deduplicate each organization once per UTC day", () => {
  const runAt = new Date("2026-12-18T23:59:00.000Z");
  assert.equal(
    scheduledAlertEventKey("organization-id", runAt),
    "scheduled-inventory-alert:2026-12-18:organization-id",
  );
  assert.notEqual(
    scheduledAlertEventKey("organization-id", new Date("2026-12-19T00:01:00.000Z")),
    scheduledAlertEventKey("organization-id", runAt),
  );
});

test("scheduled inventory alerts create one notification per organization per UTC day", async () => {
  const originalUserFind = User.find;
  const originalInventoryFind = BloodInventory.find;
  const originalInventoryAggregate = BloodInventory.aggregate;
  const originalNotificationFindOneAndUpdate = Notification.findOneAndUpdate;
  const organizationId = "507f1f77bcf86cd799439011";
  const insertedNotifications = new Map();

  User.find = (filter) => ({
    select() {
      return {
        lean: async () => (filter.role ? [{ _id: organizationId }] : []),
      };
    },
  });
  BloodInventory.find = (filter) => {
    const records = filter.expiryDate.$gt ? [{ batchId: "private-batch" }] : [];
    return {
      populate() {
        return this;
      },
      sort: async () => records,
    };
  };
  BloodInventory.aggregate = async () => [];
  Notification.findOneAndUpdate = async (filter, update) => {
    if (insertedNotifications.has(filter.dedupeKey)) {
      return { lastErrorObject: { updatedExisting: true }, value: null };
    }
    const notification = {
      ...update.$setOnInsert,
      recipient: filter.recipient,
    };
    insertedNotifications.set(filter.dedupeKey, notification);
    return { lastErrorObject: { upserted: "notification-id" }, value: notification };
  };

  try {
    const firstRun = await sendScheduledInventoryAlerts(new Date("2026-12-18T23:59:00.000Z"));
    const repeatRun = await sendScheduledInventoryAlerts(new Date("2026-12-18T23:59:30.000Z"));
    const nextDayRun = await sendScheduledInventoryAlerts(new Date("2026-12-19T00:01:00.000Z"));

    assert.equal(firstRun.notificationsCreated, 1);
    assert.equal(repeatRun.notificationsCreated, 0);
    assert.equal(nextDayRun.notificationsCreated, 1);
    assert.equal(insertedNotifications.size, 2);
  } finally {
    User.find = originalUserFind;
    BloodInventory.find = originalInventoryFind;
    BloodInventory.aggregate = originalInventoryAggregate;
    Notification.findOneAndUpdate = originalNotificationFindOneAndUpdate;
  }
});
