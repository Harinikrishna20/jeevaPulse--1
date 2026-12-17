const mongoose = require("mongoose");
const { bloodGroups } = require("./User");
const { components } = require("./BloodRequest");

const bloodInventorySchema = new mongoose.Schema({
  organization: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  batchId: {
    type: String,
    required: true,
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
  totalUnits: {
    type: Number,
    required: true,
    min: 1,
    max: 10000,
    validate: {
      validator: Number.isInteger,
      message: "Units must be a whole number",
    },
  },
  availableUnits: {
    type: Number,
    required: true,
    min: 0,
    validate: {
      validator: Number.isInteger,
      message: "Available units must be a whole number",
    },
  },
  reservedUnits: {
    type: Number,
    default: 0,
    min: 0,
  },
  issuedUnits: {
    type: Number,
    default: 0,
    min: 0,
  },
  transferredUnits: {
    type: Number,
    default: 0,
    min: 0,
  },
  disposedUnits: {
    type: Number,
    default: 0,
    min: 0,
  },
  isDemo: {
    type: Boolean,
    default: false,
    index: true,
  },
}, {
  timestamps: true,
});

bloodInventorySchema.index({ organization: 1, batchId: 1 }, { unique: true });
bloodInventorySchema.index({ organization: 1, expiryDate: 1 });
bloodInventorySchema.index({ organization: 1, bloodGroup: 1, component: 1, expiryDate: 1 });

const BloodInventory = mongoose.model("BloodInventory", bloodInventorySchema);

module.exports = { BloodInventory };
