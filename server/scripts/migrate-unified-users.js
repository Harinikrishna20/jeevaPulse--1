require("dotenv").config();

const mongoose = require("mongoose");
const { connectDatabase } = require("../config/database");
const { BloodRequest } = require("../models/BloodRequest");
const { Hospital } = require("../models/Hospital");
const { DonorProfile } = require("../models/DonorProfile");
const { HospitalStaff } = require("../models/HospitalStaff");
const { User } = require("../models/User");

async function run() {
  if (!process.env.MONGODB_URI) {
    throw new Error("Set MONGODB_URI before migrating user accounts.");
  }

  await connectDatabase(process.env.MONGODB_URI);
  const legacyFilter = { role: { $in: ["donor", "requester"] } };
  const legacyCount = await User.countDocuments(legacyFilter);
  const organizationAccounts = await User.find({
    role: { $in: ["hospital", "blood_bank"] },
    organizationName: { $exists: true, $ne: "" },
  }).select("_id organizationName role phone city verificationStatus isActive isDemo").lean();
  const unlinkedRequests = await BloodRequest.countDocuments({
    hospitalId: { $exists: false },
    hospitalName: { $exists: true, $ne: "" },
  });

  if (!process.argv.includes("--apply")) {
    console.log(`Dry run: ${legacyCount} donor/requester accounts would be converted to common user accounts.`);
    console.log(`Dry run: ${organizationAccounts.length} existing hospital/blood-bank accounts would be linked to facility records.`);
    console.log(`Dry run: up to ${unlinkedRequests} existing requests could be linked to unverified hospital records.`);
    console.log("Review the counts, back up MongoDB, then rerun with --apply.");
    return;
  }

  const donorAccounts = await User.find({ role: "donor" }).select("_id isDemo").lean();
  const migrated = await User.updateMany(legacyFilter, { $set: { role: "user" } }, { runValidators: true });
  if (donorAccounts.length > 0) {
    await DonorProfile.bulkWrite(donorAccounts.map((user) => ({
      updateOne: {
        filter: { user: user._id },
        update: { $setOnInsert: { user: user._id, isDemo: Boolean(user.isDemo) } },
        upsert: true,
      },
    })));
  }

  let linkedOrganizations = 0;
  for (const account of organizationAccounts) {
    const hospital = await Hospital.findOneAndUpdate(
      { legacyOrganization: account._id },
      {
        $setOnInsert: {
          hospitalName: account.organizationName,
          city: account.city,
          contactNumber: account.phone,
          bloodBankAvailable: account.role === "blood_bank",
          verificationStatus: account.verificationStatus === "verified"
            ? "verified"
            : account.verificationStatus === "rejected"
              ? "rejected"
              : "pending",
          isActive: account.isActive,
          isDemo: Boolean(account.isDemo),
          createdBy: account._id,
          legacyOrganization: account._id,
        },
      },
      { new: true, upsert: true, runValidators: true },
    );
    const accountStatus = hospital.verificationStatus === "verified" && hospital.isActive
      ? "active"
      : hospital.verificationStatus === "rejected" || !hospital.isActive
        ? "suspended"
        : "pending";
    await HospitalStaff.findOneAndUpdate(
      { userId: account._id },
      {
        $setOnInsert: {
          userId: account._id,
          hospitalId: hospital._id,
          permissions: ["requests:read", "requests:verify", "requests:update", "bloodBank:update", "donations:read"],
          accountStatus,
          assignedBy: account._id,
        },
      },
      { upsert: true, runValidators: true, setDefaultsOnInsert: true },
    );
    linkedOrganizations += 1;
  }

  const requestsWithoutHospital = await BloodRequest.find({
    hospitalId: { $exists: false },
    hospitalName: { $exists: true, $ne: "" },
  }).select("_id hospitalName city requester status").lean();
  for (const request of requestsWithoutHospital) {
    let hospital = await Hospital.findOne({
      hospitalName: { $regex: `^${escapeRegex(request.hospitalName)}$`, $options: "i" },
      city: { $regex: `^${escapeRegex(request.city)}$`, $options: "i" },
    });
    if (!hospital) {
      hospital = await Hospital.create({
        hospitalName: request.hospitalName,
        city: request.city || undefined,
        verificationStatus: "pending",
        createdBy: request.requester,
      });
    }
    await BloodRequest.updateOne(
      { _id: request._id, hospitalId: { $exists: false } },
      {
        $set: {
          hospitalId: hospital._id,
          hospitalNameSnapshot: hospital.hospitalName,
          hospitalVerificationStatus: "pending",
          workflowStatus: ["fulfilled", "completed"].includes(request.status)
            ? "completed"
            : request.status === "cancelled"
              ? "cancelled"
              : "pending_hospital_verification",
        },
      },
    );
  }
  await BloodRequest.updateMany(
    { hospitalVerificationStatus: { $exists: false } },
    { $set: { hospitalVerificationStatus: "pending" } },
  );
  await BloodRequest.updateMany(
    { workflowStatus: { $exists: false }, status: { $in: ["open", "in_progress"] } },
    { $set: { workflowStatus: "pending_hospital_verification" } },
  );
  await BloodRequest.updateMany(
    { workflowStatus: { $exists: false }, status: "fulfilled" },
    { $set: { workflowStatus: "completed" } },
  );
  await BloodRequest.updateMany(
    { workflowStatus: { $exists: false }, status: "cancelled" },
    { $set: { workflowStatus: "cancelled" } },
  );
  console.log(`Converted ${migrated.modifiedCount} accounts, linked ${linkedOrganizations} existing facilities, and attached ${requestsWithoutHospital.length} requests to pending hospital records.`);
}

function escapeRegex(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

run()
  .catch((error) => {
    console.error("Unified user migration failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });
