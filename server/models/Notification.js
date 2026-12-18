const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema({
  recipient: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  actor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null,
  },
  type: {
    type: String,
    enum: [
      "donor_response",
      "donor_match_request",
      "volunteer_response",
      "request_status",
      "request_priority",
      "emergency_attention",
      "inventory_alert",
      "transfer_offer",
      "transfer_update",
      "donation_submitted",
      "donation_verified",
      "donation_rejected",
      "organization_verified",
      "organization_rejected",
    ],
    required: true,
  },
  title: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100,
  },
  message: {
    type: String,
    required: true,
    trim: true,
    maxlength: 300,
  },
  resourceType: {
    type: String,
    enum: ["blood_request", "inventory", "inventory_transfer", "donation_record", "organization"],
    required: true,
  },
  resourceId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
  },
  dedupeKey: {
    type: String,
    required: true,
    maxlength: 300,
  },
  readAt: {
    type: Date,
    default: null,
  },
  isDemo: {
    type: Boolean,
    default: false,
    index: true,
  },
}, {
  timestamps: true,
});

notificationSchema.index({ recipient: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, readAt: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, dedupeKey: 1 }, { unique: true });

const Notification = mongoose.model("Notification", notificationSchema);

module.exports = { Notification };
