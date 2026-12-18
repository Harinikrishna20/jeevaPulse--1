const mongoose = require("mongoose");

const adminAIAnalysisSchema = new mongoose.Schema({
  targetType: {
    type: String,
    enum: ["hospital", "blood_request"],
    required: true,
    index: true,
  },
  targetId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    index: true,
  },
  triggeredBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
  },
  triggerSource: {
    type: String,
    enum: ["request_created", "admin_request", "admin_hospital"],
    required: true,
  },
  provider: {
    type: String,
    enum: ["rules", "gemini"],
    required: true,
  },
  status: {
    type: String,
    enum: ["pending", "completed", "failed"],
    required: true,
    index: true,
  },
  riskLevel: {
    type: String,
    enum: ["low", "medium", "high"],
    default: "low",
    required: true,
  },
  recommendation: {
    type: String,
    required: true,
    maxlength: 80,
  },
  ruleAssessment: {
    type: mongoose.Schema.Types.Mixed,
    required: true,
  },
  aiAssessment: {
    type: mongoose.Schema.Types.Mixed,
    default: null,
  },
  failureCode: {
    type: String,
    enum: ["not_configured", "provider_unavailable", "invalid_response", "documents_missing"],
  },
}, {
  timestamps: { createdAt: true, updatedAt: false },
});

adminAIAnalysisSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });
adminAIAnalysisSchema.index({ riskLevel: 1, createdAt: -1 });

const AdminAIAnalysis = mongoose.model("AdminAIAnalysis", adminAIAnalysisSchema);

module.exports = { AdminAIAnalysis };
