const mongoose = require("mongoose");

const verificationStatuses = ["pending", "verified", "rejected"];

const hospitalSchema = new mongoose.Schema({
  hospitalName: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 120,
  },
  officialEmail: {
    type: String,
    trim: true,
    lowercase: true,
    maxlength: 254,
  },
  registrationNumber: {
    type: String,
    trim: true,
    maxlength: 120,
  },
  address: {
    type: String,
    trim: true,
    maxlength: 240,
  },
  city: {
    type: String,
    trim: true,
    maxlength: 100,
  },
  state: {
    type: String,
    trim: true,
    maxlength: 100,
  },
  contactNumber: {
    type: String,
    trim: true,
    maxlength: 20,
  },
  bloodBankAvailable: {
    type: Boolean,
    default: false,
  },
  verificationStatus: {
    type: String,
    enum: verificationStatuses,
    default: "pending",
    required: true,
    index: true,
  },
  verificationNotes: {
    type: String,
    trim: true,
    maxlength: 500,
  },
  isActive: {
    type: Boolean,
    default: true,
    index: true,
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
  },
  legacyOrganization: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    unique: true,
    sparse: true,
  },
  isDemo: {
    type: Boolean,
    default: false,
    index: true,
  },
}, {
  timestamps: true,
});

hospitalSchema.index({ verificationStatus: 1, isActive: 1, hospitalName: 1 });
hospitalSchema.index({ verificationStatus: 1, isActive: 1, city: 1, hospitalName: 1 });
hospitalSchema.index({ officialEmail: 1 });

const Hospital = mongoose.model("Hospital", hospitalSchema);

module.exports = { Hospital, verificationStatuses };
