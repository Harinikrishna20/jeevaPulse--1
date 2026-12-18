const crypto = require("node:crypto");
const path = require("node:path");
const { GridFSBucket, ObjectId } = require("mongodb");
const mongoose = require("mongoose");
const { HospitalVerificationDocument } = require("../models/HospitalVerificationDocument");
const AppError = require("../utils/app-error");

const bucketName = "hospitalVerificationDocuments";
const maxDocumentSize = 5 * 1024 * 1024;
const mimeSignatures = {
  "application/pdf": (buffer) => buffer.subarray(0, 5).toString("ascii") === "%PDF-",
  "image/jpeg": (buffer) => buffer.length >= 3
    && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff,
  "image/png": (buffer) => buffer.length >= 8
    && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
};

function getDocumentEncryptionKey(environment = process.env) {
  const configured = environment.HOSPITAL_DOCUMENT_ENCRYPTION_KEY?.trim();
  if (!configured) {
    throw new AppError(503, "Hospital document storage is not configured. Set HOSPITAL_DOCUMENT_ENCRYPTION_KEY on the server.");
  }
  const key = /^[a-f0-9]{64}$/i.test(configured)
    ? Buffer.from(configured, "hex")
    : Buffer.from(configured, "base64");
  if (key.length !== 32) {
    throw new AppError(500, "HOSPITAL_DOCUMENT_ENCRYPTION_KEY must encode exactly 32 bytes");
  }
  return key;
}

function encryptDocument(buffer, environment = process.env) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getDocumentEncryptionKey(environment), iv);
  const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()]);
  return {
    buffer: encrypted,
    encryptionIv: iv.toString("hex"),
    encryptionTag: cipher.getAuthTag().toString("hex"),
  };
}

function decryptDocument(buffer, document, environment = process.env) {
  try {
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      getDocumentEncryptionKey(environment),
      Buffer.from(document.encryptionIv, "hex"),
    );
    decipher.setAuthTag(Buffer.from(document.encryptionTag, "hex"));
    return Buffer.concat([decipher.update(buffer), decipher.final()]);
  } catch (error) {
    if (error.statusCode) {
      throw error;
    }
    throw new AppError(503, "Hospital document decryption failed. Check the server encryption key.");
  }
}

function getBucket() {
  if (!mongoose.connection.db) {
    throw new AppError(503, "Document storage is unavailable until MongoDB is connected");
  }
  return new GridFSBucket(mongoose.connection.db, { bucketName });
}

function validateDocumentFile(file) {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    throw new AppError(400, "Choose at least one non-empty document to upload");
  }
  if (file.buffer.length > maxDocumentSize) {
    throw new AppError(413, "Each document must be 5 MB or smaller");
  }
  if (!mimeSignatures[file.mimetype]?.(file.buffer)) {
    throw new AppError(400, "The file contents do not match a supported PDF, JPEG, or PNG document");
  }
}

function safeOriginalName(filename) {
  const basename = path.basename(filename || "hospital-document");
  return basename.replace(/[^\w.-]/g, "_").slice(0, 120) || "hospital-document";
}

function uploadToGridFs(bucket, document) {
  const extension = document.mimetype === "application/pdf"
    ? ".pdf"
    : document.mimetype === "image/png"
      ? ".png"
      : ".jpg";
  const filename = `${new ObjectId().toString()}${extension}`;
  const stream = bucket.openUploadStream(filename, {
    contentType: document.mimetype,
    metadata: {
      hospitalId: document.hospitalId.toString(),
      uploadedBy: document.uploadedBy.toString(),
      encryptionAlgorithm: "aes-256-gcm",
      encryptionIv: document.encryptionIv,
      encryptionTag: document.encryptionTag,
    },
  });
  return new Promise((resolve, reject) => {
    stream.once("error", reject);
    stream.once("finish", () => resolve(stream.id));
    stream.end(document.buffer);
  });
}

function deleteFromGridFs(bucket, fileId) {
  return new Promise((resolve, reject) => {
    bucket.delete(fileId, (error) => (error ? reject(error) : resolve()));
  });
}

async function storeHospitalDocuments({
  hospitalId,
  uploadedBy,
  uploadedByRole,
  category,
  files,
}) {
  if (!["registration_license", "supporting"].includes(category)) {
    throw new AppError(400, "Choose a supported document category");
  }
  if (!Array.isArray(files) || files.length === 0) {
    throw new AppError(400, "Choose at least one document to upload");
  }
  files.forEach(validateDocumentFile);
  const bucket = getBucket();
  const stored = [];

  try {
    for (const file of files) {
      const encrypted = encryptDocument(file.buffer);
      const gridFsId = await uploadToGridFs(bucket, {
        ...file,
        ...encrypted,
        hospitalId,
        uploadedBy,
      });
      try {
        const [record] = await HospitalVerificationDocument.create([{
          hospitalId,
          gridFsId,
          originalName: safeOriginalName(file.originalname),
          mimeType: file.mimetype,
          size: file.buffer.length,
          encryptionIv: encrypted.encryptionIv,
          encryptionTag: encrypted.encryptionTag,
          category,
          uploadedBy,
          uploadedByRole,
        }]);
        stored.push(record);
      } catch (error) {
        await deleteFromGridFs(bucket, gridFsId);
        throw error;
      }
    }
  } catch (error) {
    await Promise.all(stored.map((record) => Promise.all([
      HospitalVerificationDocument.deleteOne({ _id: record._id }),
      deleteFromGridFs(bucket, record.gridFsId),
    ])));
    throw error;
  }
  return stored;
}

async function readHospitalDocument(document) {
  const bucket = getBucket();
  return new Promise((resolve, reject) => {
    const chunks = [];
    bucket.openDownloadStream(document.gridFsId)
      .on("data", (chunk) => chunks.push(chunk))
      .once("error", reject)
      .once("end", () => {
        try {
          resolve(decryptDocument(Buffer.concat(chunks), document));
        } catch (error) {
          reject(error);
        }
      });
  });
}

module.exports = {
  bucketName,
  decryptDocument,
  encryptDocument,
  getDocumentEncryptionKey,
  maxDocumentSize,
  readHospitalDocument,
  safeOriginalName,
  storeHospitalDocuments,
  validateDocumentFile,
};
