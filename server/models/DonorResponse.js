const mongoose = require("mongoose");

const donorResponseSchema = new mongoose.Schema({
  request: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "BloodRequest",
    required: true,
  },
  donor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  status: {
    type: String,
    enum: ["interested", "withdrawn"],
    default: "interested",
  },
  isDemo: {
    type: Boolean,
    default: false,
    index: true,
  },
}, {
  timestamps: true,
});

donorResponseSchema.index({ request: 1, donor: 1 }, { unique: true });
donorResponseSchema.index({ donor: 1, createdAt: -1 });

const DonorResponse = mongoose.model("DonorResponse", donorResponseSchema);

module.exports = { DonorResponse };
