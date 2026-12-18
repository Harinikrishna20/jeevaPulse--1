const { Hospital } = require("../models/Hospital");
const AppError = require("../utils/app-error");

const publicFacilityFilter = {
  verificationStatus: "verified",
  isActive: true,
  isDemo: { $ne: true },
};

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildHospitalSearchFilter(searchTerm) {
  const filter = { ...publicFacilityFilter };
  if (searchTerm) {
    const prefix = { $regex: `^${escapeRegex(searchTerm)}`, $options: "i" };
    filter.$or = [
      { hospitalName: prefix },
      { city: prefix },
      { address: prefix },
      { state: prefix },
    ];
  }
  return filter;
}

function serializeHospital(hospital) {
  return {
    id: hospital._id.toString(),
    name: hospital.hospitalName,
    address: hospital.address || null,
    city: hospital.city,
    state: hospital.state || null,
    contactNumber: hospital.contactNumber || null,
    bloodBankAvailable: Boolean(hospital.bloodBankAvailable),
    verificationStatus: hospital.verificationStatus,
    source: "registered",
    isDemo: Boolean(hospital.isDemo),
  };
}

async function searchHospitals(request, response) {
  const searchTerm = typeof request.query.q === "string" ? request.query.q.trim() : "";
  if (!searchTerm) {
    return response.json({ items: [] });
  }

  const limit = Math.min(Number(request.query.limit) || 8, 20);
  const hospitals = await Hospital.find(buildHospitalSearchFilter(searchTerm))
    .select("_id hospitalName address city state contactNumber bloodBankAvailable verificationStatus isDemo")
    .sort({ hospitalName: 1, _id: 1 })
    .limit(limit)
    .lean();

  return response.json({ items: hospitals.map(serializeHospital) });
}

async function getHospital(request, response) {
  const hospital = await Hospital.findOne({
    _id: request.params.id,
    ...publicFacilityFilter,
  })
    .select("_id hospitalName address city state contactNumber bloodBankAvailable verificationStatus isDemo")
    .lean();

  if (!hospital) {
    throw new AppError(404, "Verified hospital not found");
  }

  return response.json({ hospital: serializeHospital(hospital) });
}

async function submitHospital(request, response) {
  const { hospitalName, address, city, state, contactNumber, bloodBankAvailable } = request.body;
  const existing = await Hospital.findOne({
    hospitalName: { $regex: `^${escapeRegex(hospitalName.trim())}$`, $options: "i" },
    city: { $regex: `^${escapeRegex(city.trim())}$`, $options: "i" },
    isActive: true,
  });
  if (existing) {
    if (existing.verificationStatus === "verified") {
      return response.json({ hospital: serializeHospital(existing), alreadyVerified: true });
    }
    if (existing.createdBy?.toString() === request.user._id.toString()) {
      return response.status(200).json({
        hospital: { id: existing._id.toString(), name: existing.hospitalName, city: existing.city },
        verificationStatus: existing.verificationStatus,
      });
    }
    throw new AppError(409, "This hospital has already been submitted and is awaiting review.");
  }

  const hospital = await Hospital.create({
    hospitalName: hospitalName.trim(),
    address: address.trim(),
    city: city.trim(),
    state: state?.trim(),
    contactNumber: contactNumber.trim(),
    bloodBankAvailable: Boolean(bloodBankAvailable),
    verificationStatus: "pending",
    createdBy: request.user._id,
  });
  return response.status(201).json({
    hospital: { id: hospital._id.toString(), name: hospital.hospitalName, city: hospital.city },
    verificationStatus: hospital.verificationStatus,
  });
}

module.exports = {
  buildHospitalSearchFilter,
  getHospital,
  searchHospitals,
  serializeHospital,
  submitHospital,
};
