const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");

const roles = ["user", "donor", "requester", "hospital", "blood_bank", "volunteer", "admin"];
const bloodGroups = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

const userSchema = new mongoose.Schema({
  fullName: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 80,
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    maxlength: 254,
    match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  },
  dateOfBirth: {
    type: Date,
    validate: {
      validator: (dateOfBirth) => !dateOfBirth || dateOfBirth <= new Date(),
      message: "Date of birth cannot be in the future",
    },
  },
  googleId: {
    type: String,
    select: false,
  },
  passwordHash: {
    type: String,
    required: true,
    select: false,
  },
  role: {
    type: String,
    required: true,
    enum: roles,
  },
  phone: {
    type: String,
    trim: true,
    maxlength: 20,
  },
  city: {
    type: String,
    trim: true,
    maxlength: 100,
  },
  bloodGroup: {
    type: String,
    enum: bloodGroups,
  },
  organizationName: {
    type: String,
    trim: true,
    maxlength: 120,
  },
  verificationStatus: {
    type: String,
    enum: ["not_required", "pending", "verified", "rejected"],
    default: "not_required",
  },
  isActive: {
    type: Boolean,
    default: true,
  },
  isDemo: {
    type: Boolean,
    default: false,
    index: true,
  },
  emailNotificationsEnabled: {
    type: Boolean,
    default: false,
  },
  emailNotificationsPending: {
    type: Boolean,
    default: false,
  },
  emailNotificationsVerifiedAt: {
    type: Date,
    default: null,
  },
  emailNotificationsVerificationTokenHash: {
    type: String,
    select: false,
    index: true,
  },
  emailNotificationsVerificationExpiresAt: {
    type: Date,
    select: false,
  },
  emailNotificationsVerificationSentAt: {
    type: Date,
    select: false,
  },
  tokenVersion: {
    type: Number,
    default: 0,
    select: false,
  },
  passwordResetTokenHash: {
    type: String,
    select: false,
    index: true,
  },
  passwordResetExpiresAt: {
    type: Date,
    select: false,
  },
}, {
  timestamps: true,
  toJSON: {
    transform(_document, record) {
      delete record.emailNotificationsVerificationTokenHash;
      delete record.emailNotificationsVerificationExpiresAt;
      delete record.emailNotificationsVerificationSentAt;
      delete record.passwordHash;
      delete record.googleId;
      delete record.passwordResetTokenHash;
      delete record.passwordResetExpiresAt;
      delete record.tokenVersion;
      delete record.__v;
      return record;
    },
  },
});

userSchema.methods.comparePassword = function comparePassword(password) {
  return bcrypt.compare(password, this.passwordHash);
};

userSchema.index({ role: 1, verificationStatus: 1, isActive: 1, organizationName: 1 });
userSchema.index({ role: 1, verificationStatus: 1, isActive: 1, city: 1 });
userSchema.index({ googleId: 1 }, { unique: true, sparse: true, name: "google_id_unique" });

const User = mongoose.model("User", userSchema);

module.exports = { User, roles, bloodGroups };
