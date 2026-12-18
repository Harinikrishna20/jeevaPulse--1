const mongoose = require("mongoose");

const hospitalVerificationDocumentSchema = new mongoose.Schema({
  hospitalId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Hospital",
    required: true,
    index: true,
  },
  gridFsId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    unique: true,
  },
  originalName: {
    type: String,
    required: true,
    maxlength: 120,
  },
  mimeType: {
    type: String,
    enum: ["application/pdf", "image/jpeg", "image/png"],
    required: true,
  },
  size: {
    type: Number,
    required: true,
    min: 1,
    max: 5 * 1024 * 1024,
  },
  encryptionIv: {
    type: String,
    required: true,
    match: /^[a-f0-9]{24}$/,
  },
  encryptionTag: {
    type: String,
    required: true,
    match: /^[a-f0-9]{32}$/,
  },
  category: {
    type: String,
    enum: ["registration_license", "supporting"],
    required: true,
  },
  uploadedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  uploadedByRole: {
    type: String,
    enum: ["admin", "hospital"],
    required: true,
  },
}, {
  timestamps: { createdAt: true, updatedAt: false },
});

hospitalVerificationDocumentSchema.index({ hospitalId: 1, createdAt: -1 });

const HospitalVerificationDocument = mongoose.model(
  "HospitalVerificationDocument",
  hospitalVerificationDocumentSchema,
);

module.exports = { HospitalVerificationDocument };
