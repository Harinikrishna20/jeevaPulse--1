const mongoose = require("mongoose");
const { bloodGroups } = require("./User");

const components = ["whole_blood", "packed_red_blood_cells", "platelets", "plasma"];
const priorities = ["standard", "urgent", "emergency"];
const statuses = ["open", "in_progress", "fulfilled", "cancelled"];

const historySchema = new mongoose.Schema({
  status: {
    type: String,
    enum: statuses,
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

const priorityHistorySchema = new mongoose.Schema({
  fromPriority: {
    type: String,
    enum: priorities,
  },
  toPriority: {
    type: String,
    enum: priorities,
    required: true,
  },
  actor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  reason: {
    type: String,
    trim: true,
    minlength: 10,
    maxlength: 300,
    required: true,
  },
  changedAt: {
    type: Date,
    default: Date.now,
  },
}, { _id: false });

const bloodRequestSchema = new mongoose.Schema({
  requester: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    index: true,
  },
  createdByRole: {
    type: String,
    enum: ["requester", "hospital"],
    required: true,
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
  quantity: {
    type: Number,
    required: true,
    min: 1,
    max: 1000,
    validate: {
      validator: Number.isInteger,
      message: "Quantity must be a whole number",
    },
  },
  priority: {
    type: String,
    enum: priorities,
    default: "standard",
  },
  city: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100,
  },
  hospitalName: {
    type: String,
    trim: true,
    maxlength: 120,
  },
  patientReference: {
    type: String,
    trim: true,
    maxlength: 80,
  },
  requiredBy: {
    type: Date,
  },
  notes: {
    type: String,
    trim: true,
    maxlength: 500,
  },
  status: {
    type: String,
    enum: statuses,
    default: "open",
    index: true,
  },
  statusHistory: {
    type: [historySchema],
    default: [],
  },
  priorityHistory: {
    type: [priorityHistorySchema],
    default: [],
  },
  isDemo: {
    type: Boolean,
    default: false,
    index: true,
  },
  inventoryRevision: {
    type: Number,
    default: 0,
    select: false,
  },
}, {
  timestamps: true,
});

bloodRequestSchema.index({ status: 1, city: 1, bloodGroup: 1, createdAt: -1 });
bloodRequestSchema.index({ requester: 1, createdAt: -1 });

const BloodRequest = mongoose.model("BloodRequest", bloodRequestSchema);

module.exports = { BloodRequest, components, priorities, statuses };
