const { User } = require("../models/User");
const {
  assertDemoManagementEnabled,
  countDemoRecords,
  generateDemoRecords,
  resetDemoRecords,
} = require("../services/demo-data-service");

async function getDemoDataSummary(_request, response) {
  assertDemoManagementEnabled();
  const [counts, firstRecord, lastRecord] = await Promise.all([
    countDemoRecords(),
    User.findOne({ isDemo: true }).sort({ createdAt: 1 }).select("createdAt").lean(),
    User.findOne({ isDemo: true }).sort({ createdAt: -1 }).select("createdAt").lean(),
  ]);
  return response.json({
    label: "Demo Data – Fictional Records",
    counts,
    dateRange: firstRecord && lastRecord ? {
      start: firstRecord.createdAt,
      end: lastRecord.createdAt,
    } : null,
  });
}

async function generateDemoData(_request, response) {
  assertDemoManagementEnabled();
  const result = await generateDemoRecords(process.env.DEMO_ACCOUNT_PASSWORD);
  return response.status(201).json({
    label: "Demo Data – Fictional Records",
    ...result,
  });
}

async function clearDemoData(_request, response) {
  assertDemoManagementEnabled();
  return response.json({
    label: "Demo Data – Fictional Records",
    deleted: await resetDemoRecords(),
  });
}

module.exports = {
  clearDemoData,
  generateDemoData,
  getDemoDataSummary,
};
