const mongoose = require("mongoose");

const permissions = [
  "requests:read",
  "requests:verify",
  "requests:update",
  "bloodBank:update",
  "donations:read",
];
const accountStatuses = ["pending", "active", "suspended", "revoked"];

const hospitalStaffSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    unique: true,
  },
  hospitalId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Hospital",
    required: true,
    index: true,
  },
  permissions: {
    type: [{
      type: String,
      enum: permissions,
    }],
    default: [],
  },
  accountStatus: {
    type: String,
    enum: accountStatuses,
    default: "pending",
    required: true,
    index: true,
  },
  assignedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
  },
}, {
  timestamps: true,
});

hospitalStaffSchema.index({ hospitalId: 1, accountStatus: 1 });

const HospitalStaff = mongoose.model("HospitalStaff", hospitalStaffSchema);

module.exports = { HospitalStaff, accountStatuses, permissions };
