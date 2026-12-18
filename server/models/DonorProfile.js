const mongoose = require("mongoose");

const donorProfileSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    unique: true,
  },
  availability: {
    type: String,
    enum: ["available", "unavailable", "paused"],
    default: "unavailable",
  },
  shareContactOnResponse: {
    type: Boolean,
    default: false,
  },
  shareInMatchDirectory: {
    type: Boolean,
    default: false,
  },
  lastDonationAt: {
    type: Date,
  },
  isDemo: {
    type: Boolean,
    default: false,
    index: true,
  },
}, {
  timestamps: true,
});

donorProfileSchema.index({ availability: 1, shareInMatchDirectory: 1, isDemo: 1 });

const DonorProfile = mongoose.model("DonorProfile", donorProfileSchema);

module.exports = { DonorProfile };
