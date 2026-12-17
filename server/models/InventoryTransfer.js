const mongoose = require("mongoose");
const { components } = require("./BloodRequest");
const { bloodGroups } = require("./User");

const transferStatuses = ["pending", "completed", "rejected", "returned", "cancelled"];

const statusHistorySchema = new mongoose.Schema({
  status: {
    type: String,
    enum: transferStatuses,
    required: true,
  },
  actor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  note: {
    type: String,
    trim: true,
    maxlength: 300,
  },
  changedAt: {
    type: Date,
    default: Date.now,
  },
}, { _id: false });

const inventoryTransferSchema = new mongoose.Schema({
  sourceOrganization: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  destinationOrganization: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  inventoryItem: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "BloodInventory",
    required: true,
  },
  batchId: {
    type: String,
    required: true,
    trim: true,
    maxlength: 80,
  },
  destinationBatchId: {
    type: String,
    trim: true,
    maxlength: 80,
  },
  bloodGroup: {
    type: String,
    enum: bloodGroups,
    required: true,
  },
  component: {
    type: String,
    enum: components,
    required: true,
  },
  collectionDate: {
    type: Date,
    required: true,
  },
  expiryDate: {
    type: Date,
    required: true,
  },
  quantity: {
    type: Number,
    required: true,
    min: 1,
    max: 10000,
    validate: {
      validator: Number.isInteger,
      message: "Transfer quantity must be a whole number",
    },
  },
  status: {
    type: String,
    enum: transferStatuses,
    default: "pending",
    required: true,
    index: true,
  },
  statusHistory: {
    type: [statusHistorySchema],
    default: [],
  },
  isDemo: {
    type: Boolean,
    default: false,
    index: true,
  },
  idempotencyKey: {
    type: String,
    select: false,
  },
}, {
  timestamps: true,
});

inventoryTransferSchema.index({ sourceOrganization: 1, createdAt: -1 });
inventoryTransferSchema.index({ destinationOrganization: 1, createdAt: -1 });
inventoryTransferSchema.index(
  { sourceOrganization: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: "string" } },
  },
);

const InventoryTransfer = mongoose.model("InventoryTransfer", inventoryTransferSchema);

module.exports = { InventoryTransfer, transferStatuses };
