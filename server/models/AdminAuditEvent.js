const mongoose = require("mongoose");

const auditActions = [
  "organization_verification",
  "hospital_verification",
  "hospital_staff_assignment",
  "hospital_account_create",
  "hospital_account_update",
  "hospital_account_status",
  "request_status_change",
  "request_priority_escalation",
  "request_hospital_assignment",
  "hospital_document_upload",
  "hospital_ai_analysis",
  "blood_request_ai_analysis",
  "hospital_verification_decision",
  "hospital_additional_documents",
  "admin_ai_chat",
];
const resourceTypes = [
  "organization",
  "hospital",
  "hospital_staff",
  "blood_request",
  "hospital_document",
  "admin_ai_analysis",
  "admin_ai_chat",
];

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
