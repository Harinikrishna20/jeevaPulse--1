const { HospitalStaff } = require("../models/HospitalStaff");

function requireHospitalStaff(permission) {
  return async (request, response, next) => {
    if (!["hospital", "blood_bank"].includes(request.user.role)) {
      return response.status(403).json({ error: "Hospital account access is required" });
    }

    const assignment = await HospitalStaff.findOne({
      userId: request.user._id,
      accountStatus: "active",
    }).populate("hospitalId");

    if (!assignment
      || !assignment.hospitalId
      || !assignment.hospitalId.isActive
      || assignment.hospitalId.verificationStatus !== "verified") {
      return response.status(403).json({ error: "Active hospital staff access is required" });
    }
    if (permission && !assignment.permissions.includes(permission)) {
      return response.status(403).json({ error: "Your hospital staff account does not have this permission" });
    }

    request.hospitalStaff = assignment;
    request.hospital = assignment.hospitalId;
    return next();
  };
}

module.exports = { requireHospitalStaff };
