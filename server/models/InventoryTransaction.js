const mongoose = require("mongoose");

const inventoryTransactionSchema = new mongoose.Schema({
  organization: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  inventoryItem: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "BloodInventory",
    required: true,
  },
  request: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "BloodRequest",
  },
  transfer: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "InventoryTransfer",
  },
  actor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  type: {
    type: String,
    enum: ["received", "reserved", "released", "issued", "transferred_out", "disposed"],
    required: true,
  },
  quantity: {
    type: Number,
    required: true,
    min: 1,
    validate: {
      validator: Number.isInteger,
      message: "Transaction quantity must be a whole number",
    },
  },
  reference: {
    type: String,
    trim: true,
    maxlength: 120,
  },
  reason: {
    type: String,
    trim: true,
    maxlength: 300,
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

inventoryTransactionSchema.index({ inventoryItem: 1, createdAt: -1 });
inventoryTransactionSchema.index({ organization: 1, inventoryItem: 1, request: 1, type: 1 });
inventoryTransactionSchema.index({ transfer: 1, type: 1 });
inventoryTransactionSchema.index({ organization: 1, createdAt: -1 });
inventoryTransactionSchema.index(
  { organization: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: "string" } },
  },
);

const InventoryTransaction = mongoose.model("InventoryTransaction", inventoryTransactionSchema);

module.exports = { InventoryTransaction };
