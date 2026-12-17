const { AdminAuditEvent } = require("../models/AdminAuditEvent");

async function recordAdminAuditEvent(event) {
  try {
    await AdminAuditEvent.create(event);
    return null;
  } catch (error) {
    console.error("Sensitive action succeeded, but its administrator audit event could not be saved:", error);
    return "The action was saved, but its administrator audit record could not be saved.";
  }
}

module.exports = { recordAdminAuditEvent };
