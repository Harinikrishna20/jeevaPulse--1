const multer = require("multer");

const allowedMimeTypes = new Set(["application/pdf", "image/jpeg", "image/png"]);

const uploadHospitalDocuments = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 3,
    fields: 0,
  },
  fileFilter(_request, file, callback) {
    if (!allowedMimeTypes.has(file.mimetype)) {
      const error = new Error("Upload PDF, JPEG, or PNG documents only");
      error.statusCode = 400;
      callback(error);
      return;
    }
    callback(null, true);
  },
}).array("documents", 3);

module.exports = { uploadHospitalDocuments };
