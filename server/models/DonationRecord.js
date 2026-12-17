const mongoose = require("mongoose");

const donationRecordSchema = new mongoose.Schema({
  donor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  organization: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  donationDate: {
    type: Date,
    required: true,
  },
  referenceCode: {
    type: String,
    trim: true,
    maxlength: 80,
  },
  status: {
    type: String,
    enum: ["pending", "verified", "rejected"],
    default: "pending",
    required: true,
  },
  reviewedAt: Date,
  reviewedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
  },
  rejectionReason: {
    type: String,
    trim: true,
    maxlength: 300,
  },
  isDemo: {
    type: Boolean,
    default: false,
    index: true,
  },
}, {
  timestamps: true,
});

donationRecordSchema.index({ donor: 1, organization: 1, donationDate: 1 }, { unique: true });
donationRecordSchema.index({ organization: 1, status: 1, donationDate: -1 });
donationRecordSchema.index({ donor: 1, donationDate: -1 });

donationRecordSchema.pre("validate", function validateReviewState() {
  if (this.status === "verified") {
    if (!this.reviewedAt) {
      this.invalidate("reviewedAt", "Verified donation records require a review timestamp");
    }
    if (!this.reviewedBy) {
      this.invalidate("reviewedBy", "Verified donation records require a reviewer");
    }
    if (this.rejectionReason) {
      this.invalidate("rejectionReason", "Verified donation records cannot have a rejection reason");
    }
  }

  if (this.status === "rejected" && (!this.rejectionReason || this.rejectionReason.trim().length < 10)) {
    this.invalidate("rejectionReason", "Rejected donation records require an explanation of at least 10 characters");
  }
});

const DonationRecord = mongoose.model("DonationRecord", donationRecordSchema);

module.exports = { DonationRecord };
