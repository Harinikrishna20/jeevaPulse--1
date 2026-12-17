const mongoose = require("mongoose");

const auditActions = [
  "organization_verification",
  "request_status_change",
  "request_priority_escalation",
];
const resourceTypes = ["organization", "blood_request"];

const adminAuditEventSchema = new mongoose.Schema({
  actor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  action: {
    type: String,
    enum: auditActions,
    required: true,
  },
  resourceType: {
    type: String,
    enum: resourceTypes,
    required: true,
  },
  resourceId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
  },
  fromValue: {
    type: String,
    maxlength: 50,
    default: null,
  },
  toValue: {
    type: String,
    required: true,
    maxlength: 50,
  },
  isDemo: {
    type: Boolean,
    default: false,
    index: true,
  },
}, {
  timestamps: { createdAt: true, updatedAt: false },
});

adminAuditEventSchema.index({ createdAt: -1, _id: -1 });
adminAuditEventSchema.index({ resourceType: 1, resourceId: 1, createdAt: -1 });

const AdminAuditEvent = mongoose.model("AdminAuditEvent", adminAuditEventSchema);

module.exports = { AdminAuditEvent, auditActions };
