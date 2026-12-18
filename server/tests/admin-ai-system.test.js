const assert = require("node:assert/strict");
const test = require("node:test");
const { AdminAIAnalysis } = require("../models/AdminAIAnalysis");
const { BloodInventory } = require("../models/BloodInventory");
const { BloodRequest } = require("../models/BloodRequest");
const { DonorProfile } = require("../models/DonorProfile");
const { Hospital } = require("../models/Hospital");
const { HospitalVerificationDocument } = require("../models/HospitalVerificationDocument");
const { User } = require("../models/User");
const { authorizeRoles } = require("../middleware/authorize");
const { authenticate } = require("../middleware/authenticate");
const adminRoutes = require("../routes/admin");
const {
  decryptDocument,
  encryptDocument,
  getDocumentEncryptionKey,
  validateDocumentFile,
} = require("../services/hospital-document-storage");
const {
  generateGeminiJson,
  parseGeminiJson,
} = require("../services/gemini-ai-service");
const {
  analyzeHospitalVerification,
  buildBloodRequestRuleAssessment,
  buildHospitalRuleAssessment,
} = require("../services/verification-analysis-service");
const { getAdminAIOverview } = require("../services/admin-ai-service");

const hospitalId = "507f1f77bcf86cd799439012";
const adminId = "507f1f77bcf86cd799439013";

test("admin overview metrics count only actual records and available donor profiles", async (t) => {
  const originals = {
    userCount: User.countDocuments,
    donorAggregate: DonorProfile.aggregate,
    hospitalCount: Hospital.countDocuments,
    hospitalAggregate: Hospital.aggregate,
    requestCount: BloodRequest.countDocuments,
    inventoryCount: BloodInventory.countDocuments,
    analysisCount: AdminAIAnalysis.countDocuments,
  };
  let donorPipeline;
  User.countDocuments = async (filter) => {
    assert.deepEqual(filter, {
      isDemo: { $ne: true },
      role: { $in: ["user", "donor", "requester", "volunteer"] },
    });
    return 11;
  };
  DonorProfile.aggregate = async (pipeline) => {
    donorPipeline = pipeline;
    return [{ count: 7 }];
  };
  Hospital.countDocuments = async (filter) => (
    filter.verificationStatus === "pending" ? 3 : filter.createdAt ? 1 : 13
  );
  Hospital.aggregate = async () => [{ count: 2 }];
  BloodRequest.countDocuments = async (filter) => (
    filter.createdAt ? 2 : filter.status ? 4 : 19
  );
  BloodInventory.countDocuments = async (filter) => (filter.availableUnits ? 6 : 9);
  AdminAIAnalysis.countDocuments = async () => 5;
  t.after(() => {
    User.countDocuments = originals.userCount;
    DonorProfile.aggregate = originals.donorAggregate;
    Hospital.countDocuments = originals.hospitalCount;
    Hospital.aggregate = originals.hospitalAggregate;
    BloodRequest.countDocuments = originals.requestCount;
    BloodInventory.countDocuments = originals.inventoryCount;
    AdminAIAnalysis.countDocuments = originals.analysisCount;
  });

  const result = await getAdminAIOverview(new Date("2026-01-15T12:00:00.000Z"));
  assert.deepEqual({
    registeredUsers: result.metrics.registeredUsers,
    registeredHospitals: result.metrics.registeredHospitals,
    activeDonorProfiles: result.metrics.activeDonorProfiles,
    bloodRequests: result.metrics.bloodRequests,
    inventoryBatches: result.metrics.inventoryBatches,
    pendingHospitals: result.metrics.pendingHospitals,
    pendingRequests: result.metrics.pendingRequests,
  }, {
    registeredUsers: 11,
    registeredHospitals: 13,
    activeDonorProfiles: 7,
    bloodRequests: 19,
    inventoryBatches: 9,
    pendingHospitals: 3,
    pendingRequests: 4,
  });
  assert.ok(donorPipeline.some((stage) => stage.$match?.isDemo?.$ne === true));
});

function responseStub() {
  return {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json() {},
  };
}

test("hospital verification documents require supported file signatures", () => {
  assert.doesNotThrow(() => validateDocumentFile({
    mimetype: "application/pdf",
    buffer: Buffer.from("%PDF-1.7 document"),
  }));
  assert.throws(() => validateDocumentFile({
    mimetype: "image/png",
    buffer: Buffer.from("%PDF-1.7 document"),
  }), (error) => error.statusCode === 400);
  assert.throws(() => validateDocumentFile({
    mimetype: "image/svg+xml",
    buffer: Buffer.from("<svg></svg>"),
  }), (error) => error.statusCode === 400);
});

test("hospital documents are authenticated-encrypted and require a 32-byte server key", () => {
  const encryptionKey = Buffer.alloc(32, 7).toString("base64");
  const original = Buffer.from("%PDF-1.7 private hospital license");
  const encrypted = encryptDocument(original, { HOSPITAL_DOCUMENT_ENCRYPTION_KEY: encryptionKey });
  assert.notDeepEqual(encrypted.buffer, original);
  assert.deepEqual(decryptDocument(encrypted.buffer, encrypted, {
    HOSPITAL_DOCUMENT_ENCRYPTION_KEY: encryptionKey,
  }), original);
  assert.throws(() => decryptDocument(encrypted.buffer, encrypted, {
    HOSPITAL_DOCUMENT_ENCRYPTION_KEY: Buffer.alloc(32, 8).toString("base64"),
  }), (error) => error.statusCode === 503);
  assert.throws(() => getDocumentEncryptionKey({}), (error) => error.statusCode === 503);
  assert.throws(() => getDocumentEncryptionKey({ HOSPITAL_DOCUMENT_ENCRYPTION_KEY: "short" }), (error) => error.statusCode === 500);
});

test("hospital rule checks identify missing information and document mismatches without approval", () => {
  const report = buildHospitalRuleAssessment({
    hospitalName: "Apollo Care",
    officialEmail: "office@apollo.example",
    contactNumber: "+1 555 111 2222",
    address: "100 Main Road",
    city: "Mysuru",
    registrationNumber: "REG-123",
  }, [{ category: "registration_license" }], {
    extractedFields: {
      hospitalName: "Apollo Care",
      officialEmail: "office@apollo.example",
      contactNumber: "+1 555 999 0000",
      address: "100 Main Road",
      city: "Mysuru",
      registrationNumber: "REG-999",
    },
    missingInformation: [],
    suspiciousIndicators: [],
    summary: "Document fields were extracted.",
  });
  assert.equal(report.recommendation, "Potential inconsistency detected");
  assert.equal(report.riskLevel, "high");
  assert.deepEqual(report.inconsistencies.map((item) => item.field), ["contactNumber", "registrationNumber"]);
  assert.equal(report.humanApprovalRequired, true);
  assert.equal(report.legalVerificationPerformed, false);

  const missing = buildHospitalRuleAssessment({
    hospitalName: "New Hospital",
    city: "Mysuru",
  }, []);
  assert.equal(missing.recommendation, "Additional documents required");
  assert.ok(missing.missingInformation.includes("officialEmail"));
  assert.ok(missing.missingInformation.includes("registration/license document"));
});

test("emergency requests with missing details are flagged for urgent review, never rejection", () => {
  const report = buildBloodRequestRuleAssessment({
    bloodGroup: "O+",
    component: "whole_blood",
    quantity: 2,
    priority: "emergency",
    hospitalName: "Apollo Care",
  }, { duplicateCount: 0, recentRequesterRequests: 1 });
  assert.equal(report.recommendation, "urgent_human_review");
  assert.equal(report.humanReviewRequired, true);
  assert.equal(report.legitimateEmergencyMustNotBeRejectedForMissingInformation, true);
  assert.ok(report.missingInformation.includes("hospitalAssignment"));
  assert.ok(report.missingInformation.includes("patientDetails"));
});

test("Gemini structured responses reject invalid JSON and missing credentials clearly", async () => {
  assert.deepEqual(parseGeminiJson({
    candidates: [{ content: { parts: [{ text: '{"intent":"overview"}' }] } }],
  }), { intent: "overview" });
  assert.throws(() => parseGeminiJson({
    candidates: [{ content: { parts: [{ text: "not json" }] } }],
  }), (error) => error.aiFailureCode === "invalid_response");
  await assert.rejects(generateGeminiJson({
    prompt: "test",
    environment: {},
  }), (error) => error.statusCode === 503 && /GEMINI_API_KEY/.test(error.message));
});

test("Gemini document analysis sends inline data only from the backend and parses JSON", async (t) => {
  const originalFetch = global.fetch;
  let capturedUrl;
  let capturedBody;
  global.fetch = async (url, options) => {
    capturedUrl = url;
    capturedBody = JSON.parse(options.body);
    return {
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: '{"extractedFields":{"hospitalName":"Apollo"},"missingInformation":[],"suspiciousIndicators":[],"summary":"Read."}' }] } }],
      }),
    };
  };
  t.after(() => {
    global.fetch = originalFetch;
  });

  const result = await generateGeminiJson({
    prompt: "Extract hospital registration details.",
    documents: [{ mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7") }],
    environment: { GEMINI_API_KEY: "test-only-gemini-key", GEMINI_MODEL: "gemini-test" },
  });
  assert.equal(result.extractedFields.hospitalName, "Apollo");
  assert.match(capturedUrl, /models\/gemini-test:generateContent/);
  assert.match(capturedUrl, /key=test-only-gemini-key/);
  assert.equal(capturedBody.contents[0].parts[1].inlineData.mimeType, "application/pdf");
  assert.equal(capturedBody.contents[0].parts[1].inlineData.data, Buffer.from("%PDF-1.7").toString("base64"));
});

test("Gemini outage is explicit instead of returning a successful AI result", async (t) => {
  const originalFetch = global.fetch;
  global.fetch = async () => ({ ok: false, status: 503 });
  t.after(() => {
    global.fetch = originalFetch;
  });
  await assert.rejects(generateGeminiJson({
    prompt: "test",
    environment: { GEMINI_API_KEY: "test-only-gemini-key" },
  }), (error) => error.statusCode === 503 && error.aiFailureCode === "provider_unavailable");
});

test("missing hospital documents create a pending rules-only report, not a verification result", async (t) => {
  const originals = {
    hospitalFindById: Hospital.findById,
    documentsFind: HospitalVerificationDocument.find,
    analysisCreate: AdminAIAnalysis.create,
    geminiKey: process.env.GEMINI_API_KEY,
  };
  delete process.env.GEMINI_API_KEY;
  Hospital.findById = () => ({
    lean: async () => ({
      _id: hospitalId,
      hospitalName: "Test Hospital",
      officialEmail: "hospital@example.test",
      contactNumber: "+1 555 010 0100",
      address: "1 Test Road",
      city: "Mysuru",
    }),
  });
  HospitalVerificationDocument.find = () => ({
    sort() { return this; },
    limit() { return this; },
    lean: async () => [],
  });
  AdminAIAnalysis.create = async (record) => ({ _id: "analysis-id", ...record });
  t.after(() => {
    Hospital.findById = originals.hospitalFindById;
    HospitalVerificationDocument.find = originals.documentsFind;
    AdminAIAnalysis.create = originals.analysisCreate;
    if (originals.geminiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originals.geminiKey;
    }
  });

  const result = await analyzeHospitalVerification({ hospitalId, actorId: adminId });
  assert.equal(result.analysis.status, "pending");
  assert.equal(result.analysis.provider, "rules");
  assert.equal(result.analysis.failureCode, "documents_missing");
  assert.equal(result.analysis.ruleAssessment.legalVerificationPerformed, false);
  assert.match(result.serviceMessage, /Upload a registration\/license document/);
});

test("only administrators pass the admin API role guard", () => {
  const middleware = authorizeRoles("admin");
  const response = {
    statusCode: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json() {},
  };
  let calledNext = false;
  middleware({ user: { role: "hospital" } }, response, () => { calledNext = true; });
  assert.equal(response.statusCode, 403);
  assert.equal(calledNext, false);
  middleware({ user: { role: "admin" } }, response, () => { calledNext = true; });
  assert.equal(calledNext, true);
});

test("every AI admin route authenticates and applies the administrator-only role guard", () => {
  const aiRoutes = adminRoutes.stack
    .map((layer) => layer.route)
    .filter((route) => route && String(route.path).startsWith("/ai/"));
  assert.equal(aiRoutes.length, 9);
  for (const route of aiRoutes) {
    assert.equal(route.stack[0].handle, authenticate);
    const roleGuard = route.stack[1].handle;
    const response = responseStub();
    let calledNext = false;
    roleGuard({ user: { role: "hospital", verificationStatus: "verified" } }, response, () => { calledNext = true; });
    assert.equal(response.statusCode, 403, `${route.path} must reject hospital accounts`);
    assert.equal(calledNext, false);
  }
});
