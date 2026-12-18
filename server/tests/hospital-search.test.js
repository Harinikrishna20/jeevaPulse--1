const assert = require("node:assert/strict");
const test = require("node:test");
const mongoose = require("mongoose");
const { buildHospitalSearchFilter, serializeHospital } = require("../controllers/hospital-controller");
const { Hospital } = require("../models/Hospital");

test("hospital search filters verified active non-demo facilities by name or city prefix", () => {
  const filter = buildHospitalSearchFilter("Ap");

  assert.equal(filter.verificationStatus, "verified");
  assert.equal(filter.isActive, true);
  assert.deepEqual(filter.isDemo, { $ne: true });
  assert.deepEqual(filter.$or, [
    { hospitalName: { $regex: "^Ap", $options: "i" } },
    { city: { $regex: "^Ap", $options: "i" } },
    { address: { $regex: "^Ap", $options: "i" } },
    { state: { $regex: "^Ap", $options: "i" } },
  ]);
});

test("hospital search escapes user-provided regular-expression characters", () => {
  const filter = buildHospitalSearchFilter("A+");

  assert.equal(filter.$or[0].hospitalName.$regex, "^A\\+");
});

test("hospital search without a query returns no broad directory filter", () => {
  const filter = buildHospitalSearchFilter("");

  assert.equal(filter.$or, undefined);
  assert.equal(filter.verificationStatus, "verified");
  assert.equal(filter.isActive, true);
});

test("public hospital records expose only verified directory fields", () => {
  const id = new mongoose.Types.ObjectId();
  const record = serializeHospital({
    _id: id,
    hospitalName: "Registered Clinic",
    address: "12 Example Road",
    city: "Pune",
    state: "Maharashtra",
    contactNumber: "+91 1234567890",
    bloodBankAvailable: true,
    verificationStatus: "verified",
    isDemo: false,
  });

  assert.deepEqual(record, {
    id: id.toString(),
    name: "Registered Clinic",
    address: "12 Example Road",
    city: "Pune",
    state: "Maharashtra",
    contactNumber: "+91 1234567890",
    bloodBankAvailable: true,
    verificationStatus: "verified",
    source: "registered",
    isDemo: false,
  });
});

test("hospital directory search fields have compound indexes", () => {
  const indexes = Hospital.schema.indexes().map(([fields]) => Object.keys(fields).join(","));

  assert.ok(indexes.includes("verificationStatus,isActive,hospitalName"));
  assert.ok(indexes.includes("verificationStatus,isActive,city,hospitalName"));
});
