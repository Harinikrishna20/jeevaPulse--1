const { Hospital } = require("../models/Hospital");
const { HospitalVerificationDocument } = require("../models/HospitalVerificationDocument");
const { recordAdminAuditEvent } = require("../services/admin-audit-service");
const {
  readHospitalDocument,
  storeHospitalDocuments,
} = require("../services/hospital-document-storage");
const AppError = require("../utils/app-error");

function serializeDocument(document) {
  return {
    id: document._id,
    originalName: document.originalName,
    mimeType: document.mimeType,
    size: document.size,
    category: document.category,
    uploadedByRole: document.uploadedByRole,
    createdAt: document.createdAt,
  };
}

async function uploadDocuments(request, response, hospitalId, uploadedByRole) {
  const hospitalExists = await Hospital.exists({ _id: hospitalId });
  if (!hospitalExists) {
    throw new AppError(404, "Hospital not found");
  }
  const documents = await storeHospitalDocuments({
    hospitalId,
    uploadedBy: request.user._id,
    uploadedByRole,
    category: request.query.category,
    files: request.files,
  });
  const auditWarnings = await Promise.all(documents.map((document) => recordAdminAuditEvent({
    actor: request.user._id,
    action: "hospital_document_upload",
    resourceType: "hospital_document",
    resourceId: document._id,
    toValue: document.category,
  })));
  return response.status(201).json({
    documents: documents.map(serializeDocument),
    ...(auditWarnings.some(Boolean)
      ? { auditWarning: "One or more document uploads could not be recorded in the administrator audit log." }
      : {}),
  });
}

async function listDocuments(response, hospitalId) {
  const documents = await HospitalVerificationDocument.find({ hospitalId })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  return response.json({ documents: documents.map(serializeDocument) });
}

async function downloadDocument(response, hospitalId, documentId) {
  const document = await HospitalVerificationDocument.findOne({
    _id: documentId,
    hospitalId,
  }).lean();
  if (!document) {
    throw new AppError(404, "Hospital document not found");
  }
  const content = await readHospitalDocument(document);
  response.set({
    "Content-Type": document.mimeType,
    "Content-Length": String(content.length),
    "Content-Disposition": `attachment; filename="${document.originalName}"`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  });
  return response.send(content);
}

async function uploadAdminHospitalDocuments(request, response) {
  return uploadDocuments(request, response, request.params.hospitalId, "admin");
}

async function listAdminHospitalDocuments(request, response) {
  if (!await Hospital.exists({ _id: request.params.hospitalId })) {
    throw new AppError(404, "Hospital not found");
  }
  return listDocuments(response, request.params.hospitalId);
}

async function downloadAdminHospitalDocument(request, response) {
  return downloadDocument(response, request.params.hospitalId, request.params.documentId);
}

async function uploadOwnHospitalDocuments(request, response) {
  return uploadDocuments(request, response, request.hospital._id, "hospital");
}

async function listOwnHospitalDocuments(request, response) {
  return listDocuments(response, request.hospital._id);
}

async function downloadOwnHospitalDocument(request, response) {
  return downloadDocument(response, request.hospital._id, request.params.documentId);
}

module.exports = {
  downloadAdminHospitalDocument,
  downloadOwnHospitalDocument,
  listAdminHospitalDocuments,
  listOwnHospitalDocuments,
  uploadAdminHospitalDocuments,
  uploadOwnHospitalDocuments,
};
