const mongoose = require("mongoose");

const volunteerResponseSchema = new mongoose.Schema({
  request: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "BloodRequest",
    required: true,
  },
  volunteer: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  status: {
    type: String,
    enum: ["interested", "withdrawn"],
    default: "interested",
  },
  sharePhone: {
    type: Boolean,
    default: false,
  },
  isDemo: {
    type: Boolean,
    default: false,
    index: true,
  },
}, {
  timestamps: true,
});

volunteerResponseSchema.index({ request: 1, volunteer: 1 }, { unique: true });
volunteerResponseSchema.index({ volunteer: 1, updatedAt: -1 });
volunteerResponseSchema.index({ request: 1, status: 1 });

const VolunteerResponse = mongoose.model("VolunteerResponse", volunteerResponseSchema);

module.exports = { VolunteerResponse };
