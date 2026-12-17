require("dotenv").config();

const mongoose = require("mongoose");
const { connectDatabase } = require("../config/database");
const { sendScheduledInventoryAlerts } = require("../services/scheduled-inventory-alert-service");

async function run() {
  if (!process.env.MONGODB_URI) {
    throw new Error("Set MONGODB_URI before running scheduled inventory alerts.");
  }
  await connectDatabase(process.env.MONGODB_URI);
  const summary = await sendScheduledInventoryAlerts();
  console.log("Inventory alert run completed:", JSON.stringify(summary));
  if (summary.emailWarningCount > 0) {
    console.warn(`${summary.emailWarningCount} opted-in email alert(s) could not be delivered; in-app alerts were saved.`);
  }
}

run()
  .catch((error) => {
    console.error("Scheduled inventory alerts failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });
