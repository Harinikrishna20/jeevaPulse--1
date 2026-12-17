require("dotenv").config();

const mongoose = require("mongoose");
const { connectDatabase } = require("../config/database");
const {
  countDemoRecords,
  assertDemoManagementEnabled,
  generateDemoRecords,
  resetDemoRecords,
} = require("../services/demo-data-service");

async function run() {
  const action = process.argv[2];
  if (!["seed", "counts", "reset"].includes(action)) {
    throw new Error("Choose one command: seed, counts, or reset.");
  }
  if (!process.env.MONGODB_URI) {
    throw new Error("Set MONGODB_URI before using demo data commands.");
  }

  await connectDatabase(process.env.MONGODB_URI);
  assertDemoManagementEnabled();

  if (action === "seed") {
    console.log("Fictional JeevaPulse demo records created (or already present):");
    console.log(JSON.stringify(await generateDemoRecords(process.env.DEMO_ACCOUNT_PASSWORD), null, 2));
  } else if (action === "counts") {
    console.log("Demo-only record counts:");
    console.log(JSON.stringify(await countDemoRecords(), null, 2));
  } else {
    console.log("Deleted only records with isDemo=true:");
    console.log(JSON.stringify(await resetDemoRecords(), null, 2));
  }
}

run()
  .catch((error) => {
    console.error("Demo data command failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });
