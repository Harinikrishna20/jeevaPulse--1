const { BloodInventory } = require("../models/BloodInventory");

function getExpiryAlertDays() {
  const configured = Number(process.env.INVENTORY_EXPIRY_ALERT_DAYS);
  return Number.isInteger(configured) && configured >= 1 && configured <= 365 ? configured : 30;
}

function getLowStockThreshold() {
  const configured = Number(process.env.INVENTORY_LOW_STOCK_THRESHOLD);
  return Number.isInteger(configured) && configured >= 0 && configured <= 10000 ? configured : 5;
}

async function findInventoryAlerts(filter, now = new Date()) {
  const expiryAlertDays = getExpiryAlertDays();
  const lowStockUnits = getLowStockThreshold();
  const alertCutoff = new Date(now.getTime() + expiryAlertDays * 86400000);
  const hasUnits = [{ availableUnits: { $gt: 0 } }, { reservedUnits: { $gt: 0 } }];

  const [nearExpiry, expired, lowStock] = await Promise.all([
    BloodInventory.find({
      ...filter,
      expiryDate: { $gt: now, $lte: alertCutoff },
      $or: hasUnits,
    }).populate("organization", "organizationName fullName role").sort({ expiryDate: 1 }),
    BloodInventory.find({
      ...filter,
      expiryDate: { $lte: now },
      $or: hasUnits,
    }).populate("organization", "organizationName fullName role").sort({ expiryDate: 1 }),
    BloodInventory.aggregate([
      { $match: { ...filter, expiryDate: { $gt: now } } },
      {
        $group: {
          _id: { bloodGroup: "$bloodGroup", component: "$component" },
          availableUnits: { $sum: "$availableUnits" },
        },
      },
      { $match: { availableUnits: { $lte: lowStockUnits } } },
      {
        $project: {
          _id: 0,
          bloodGroup: "$_id.bloodGroup",
          component: "$_id.component",
          availableUnits: 1,
        },
      },
      { $sort: { bloodGroup: 1, component: 1 } },
    ]),
  ]);

  return {
    thresholds: { expiryAlertDays, lowStockUnits },
    nearExpiry,
    expired,
    lowStock,
  };
}

function summarizeInventoryAlerts({ nearExpiry, expired, lowStock }) {
  const details = [];
  if (nearExpiry.length > 0) {
    details.push(`${nearExpiry.length} batch${nearExpiry.length === 1 ? "" : "es"} near expiry`);
  }
  if (expired.length > 0) {
    details.push(`${expired.length} expired batch${expired.length === 1 ? "" : "es"}`);
  }
  if (lowStock.length > 0) {
    details.push(`${lowStock.length} low-stock group${lowStock.length === 1 ? "" : "s"}`);
  }
  if (details.length === 0) {
    return null;
  }

  return {
    title: "Inventory needs attention",
    message: `${details.join(", ")}. Review your inventory dashboard.`,
  };
}

module.exports = {
  findInventoryAlerts,
  getExpiryAlertDays,
  getLowStockThreshold,
  summarizeInventoryAlerts,
};
