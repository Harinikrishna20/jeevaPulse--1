const { HospitalStaff } = require("../models/HospitalStaff");

async function requireHospitalDocumentAccess(request, response, next) {
  if (!["hospital", "blood_bank"].includes(request.user.role)) {
    return response.status(403).json({ error: "Hospital account access is required" });
  }
  const assignment = await HospitalStaff.findOne({
    userId: request.user._id,
    accountStatus: "active",
  }).populate("hospitalId");
  if (!assignment?.hospitalId || !assignment.hospitalId.isActive) {
    return response.status(403).json({ error: "Active hospital account access is required" });
  }
  request.hospitalStaff = assignment;
  request.hospital = assignment.hospitalId;
  return next();
}

module.exports = { requireHospitalDocumentAccess };
