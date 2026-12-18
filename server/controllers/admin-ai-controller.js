const {
  analyzeBloodRequest,
  analyzeHospitalVerification,
} = require("../services/verification-analysis-service");
const {
  answerAdminQuestion,
  getAdminAIInsights,
  getAdminAIOverview,
  getAdminBloodRequestReviews,
  getAdminHospitalReviews,
  getAdminRiskAlerts,
  getAdminVerificationHistory,
} = require("../services/admin-ai-service");
const { recordAdminAuditEvent } = require("../services/admin-audit-service");

async function getAIOverview(_request, response) {
  return response.json(await getAdminAIOverview());
}

async function getAIHospitalReviews(_request, response) {
  return response.json(await getAdminHospitalReviews());
}

async function getAIBloodRequestReviews(_request, response) {
  return response.json(await getAdminBloodRequestReviews());
}

async function getAIRiskAlerts(_request, response) {
  return response.json(await getAdminRiskAlerts());
}

async function getAIInsights(_request, response) {
  return response.json(await getAdminAIInsights());
}

async function getAIHistory(_request, response) {
  return response.json(await getAdminVerificationHistory());
}

async function runHospitalAIAnalysis(request, response) {
  const result = await analyzeHospitalVerification({
    hospitalId: request.params.hospitalId,
    actorId: request.user._id,
  });
  const auditWarning = await recordAdminAuditEvent({
    actor: request.user._id,
    action: "hospital_ai_analysis",
    resourceType: "admin_ai_analysis",
    resourceId: result.analysis._id,
    fromValue: null,
    toValue: result.analysis.status,
  });
  return response.json({
    analysis: result.analysis,
    serviceMessage: result.serviceMessage,
    ...(auditWarning ? { auditWarning } : {}),
  });
}

async function runBloodRequestAIAnalysis(request, response) {
  const result = await analyzeBloodRequest({
    requestId: request.params.requestId,
    actorId: request.user._id,
    triggerSource: "admin_request",
  });
  const auditWarning = await recordAdminAuditEvent({
    actor: request.user._id,
    action: "blood_request_ai_analysis",
    resourceType: "admin_ai_analysis",
    resourceId: result.analysis._id,
    fromValue: null,
    toValue: result.analysis.status,
  });
  return response.json({
    analysis: result.analysis,
    serviceMessage: result.serviceMessage,
    ...(auditWarning ? { auditWarning } : {}),
  });
}

async function chatWithAI(request, response) {
  const result = await answerAdminQuestion(request.body.question);
  const auditWarning = await recordAdminAuditEvent({
    actor: request.user._id,
    action: "admin_ai_chat",
    resourceType: "admin_ai_chat",
    resourceId: request.user._id,
    toValue: result.intent,
  });
  return response.json({
    ...result,
    ...(auditWarning ? { auditWarning } : {}),
  });
}

module.exports = {
  chatWithAI,
  getAIBloodRequestReviews,
  getAIHistory,
  getAIHospitalReviews,
  getAIInsights,
  getAIOverview,
  getAIRiskAlerts,
  runBloodRequestAIAnalysis,
  runHospitalAIAnalysis,
};
