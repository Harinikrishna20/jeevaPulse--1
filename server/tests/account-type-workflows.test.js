const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");
const test = require("node:test");
const mongoose = require("mongoose");
const { AdminAuditEvent } = require("../models/AdminAuditEvent");
const { BloodRequest } = require("../models/BloodRequest");
const { Hospital } = require("../models/Hospital");
const { HospitalStaff } = require("../models/HospitalStaff");
const { User } = require("../models/User");
const {
  createHospitalAccount,
  updateHospitalAccount,
} = require("../controllers/admin-account-controller");
const { login, register } = require("../controllers/auth-controller");
const { listHospitalRequests } = require("../controllers/hospital-staff-controller");
const { authorizeRoles, canAccessRoles } = require("../middleware/authorize");
const { requireHospitalStaff } = require("../middleware/require-hospital-staff");
const { roleMatchesLoginType } = require("../utils/account-roles");

const userId = "507f1f77bcf86cd799439011";
const hospitalId = "507f1f77bcf86cd799439012";
const adminId = "507f1f77bcf86cd799439013";
const password = "correct-local-test-password";

function responseStub() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

function fakeUser(role, { isActive = true, dateOfBirth = new Date("1990-01-01T00:00:00.000Z") } = {}) {
  const passwordHash = bcrypt.hashSync(password, 4);
  return {
    _id: userId,
    role,
    isActive,
    verificationStatus: "verified",
    tokenVersion: 0,
    dateOfBirth,
    async comparePassword(candidate) {
      return bcrypt.compare(candidate, passwordHash);
    },
    toJSON() {
      return {
        id: userId,
        fullName: "Test account",
        email: "account@example.test",
        role,
        isActive,
        verificationStatus: "verified",
        dateOfBirth,
      };
    },
  };
}

async function invokeLogin(user, accountType, assignment = null) {
  const originalFindOne = User.findOne;
  const originalStaffFindOne = HospitalStaff.findOne;
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-jwt-secret-with-at-least-thirty-two-characters";
  User.findOne = () => ({ select: async () => user });
  HospitalStaff.findOne = () => ({
    populate() {
      return this;
    },
    lean: async () => assignment,
  });
  const response = responseStub();
  try {
    await login({
      body: { email: "account@example.test", password, accountType },
    }, response);
    return response;
  } finally {
    User.findOne = originalFindOne;
    HospitalStaff.findOne = originalStaffFindOne;
    if (previousSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = previousSecret;
    }
  }
}

test("public registration creates a personal user and that account can use User Login", async () => {
  const originalExists = User.exists;
  const originalSave = User.prototype.save;
  const originalFindOne = User.findOne;
  const previousSecret = process.env.JWT_SECRET;
  let savedUser;
  process.env.JWT_SECRET = "test-jwt-secret-with-at-least-thirty-two-characters";
  User.exists = async () => false;
  User.prototype.save = async function save() {
    savedUser = this;
    return this;
  };

  const registrationResponse = responseStub();
  try {
    await register({
      body: {
        fullName: "Test User",
        email: "person@example.test",
        password,
        dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
        role: "admin",
      },
    }, registrationResponse);

    const registeredUser = registrationResponse.body.user;
    assert.equal(registrationResponse.statusCode, 201);
    assert.equal(registeredUser.role, "user");
    assert.equal(roleMatchesLoginType("user", "user"), true);
    assert.equal(roleMatchesLoginType("admin", "user"), false);

    User.findOne = () => ({ select: async () => savedUser });
    const loginResponse = responseStub();
    await login({ body: { email: registeredUser.email, password, accountType: "user" } }, loginResponse);
    assert.equal(loginResponse.statusCode, 200);
    assert.equal(loginResponse.body.user.role, "user");
  } finally {
    User.exists = originalExists;
    User.prototype.save = originalSave;
    User.findOne = originalFindOne;
    if (previousSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = previousSecret;
    }
  }
});

test("login choices reject cross-account-type credentials", async () => {
  const regularUser = await invokeLogin(fakeUser("user"), "hospital");
  const hospitalAsUser = await invokeLogin(fakeUser("hospital"), "user");
  const adminAsHospital = await invokeLogin(fakeUser("admin"), "hospital");

  assert.equal(regularUser.statusCode, 401);
  assert.equal(hospitalAsUser.statusCode, 401);
  assert.equal(adminAsHospital.statusCode, 401);
});

test("hospital login requires an active assigned hospital and rejects inactive accounts clearly", async () => {
  const assignment = {
    permissions: ["requests:read", "requests:verify"],
    hospitalId: {
      _id: hospitalId,
      hospitalName: "Verified Hospital",
      isActive: true,
      verificationStatus: "verified",
    },
  };
  const activeResponse = await invokeLogin(fakeUser("hospital"), "hospital", assignment);
  assert.equal(activeResponse.statusCode, 200);
  assert.equal(activeResponse.body.user.hospitalStaff.hospitalId, hospitalId);

  const inactiveResponse = await invokeLogin(fakeUser("hospital", { isActive: false }), "hospital", assignment);
  assert.equal(inactiveResponse.statusCode, 403);
  assert.match(inactiveResponse.body.error, /inactive/i);

  const unassignedResponse = await invokeLogin(fakeUser("hospital"), "hospital", null);
  assert.equal(unassignedResponse.statusCode, 403);
  assert.match(unassignedResponse.body.error, /not activated/i);

  const missingResponse = await invokeLogin(null, "hospital");
  assert.equal(missingResponse.statusCode, 401);
});

test("Admin Login accepts only administrator accounts", async () => {
  const adminResponse = await invokeLogin(fakeUser("admin"), "admin");
  const userResponse = await invokeLogin(fakeUser("user"), "admin");
  assert.equal(adminResponse.statusCode, 200);
  assert.equal(adminResponse.body.user.role, "admin");
  assert.equal(userResponse.statusCode, 401);
});

test("users and hospitals cannot access the other account-type dashboards or admin APIs", () => {
  assert.equal(canAccessRoles({ role: "user" }, ["hospital"]), false);
  assert.equal(canAccessRoles({ role: "user" }, ["admin"]), false);
  assert.equal(canAccessRoles({ role: "hospital", verificationStatus: "verified" }, ["admin"]), false);
  assert.equal(canAccessRoles({ role: "admin" }, ["hospital"]), false);

  const middleware = authorizeRoles("admin");
  const response = responseStub();
  let calledNext = false;
  middleware({ user: { role: "hospital", verificationStatus: "verified" } }, response, () => { calledNext = true; });
  assert.equal(response.statusCode, 403);
  assert.equal(calledNext, false);
});

test("regular users cannot use hospital staff middleware, while hospital requests are scoped to their assignment", async () => {
  const originalStaffFindOne = HospitalStaff.findOne;
  let queriedAssignment;
  HospitalStaff.findOne = (filter) => {
    queriedAssignment = filter;
    return {
      populate: async () => ({
        hospitalId: { _id: hospitalId, isActive: true, verificationStatus: "verified" },
        permissions: ["requests:read"],
      }),
    };
  };
  const middleware = requireHospitalStaff("requests:read");
  const denied = responseStub();
  try {
    await middleware({ user: { _id: userId, role: "user" } }, denied, () => {});
    assert.equal(denied.statusCode, 403);
    assert.equal(queriedAssignment, undefined);

    const request = { user: { _id: userId, role: "hospital" } };
    let calledNext = false;
    await middleware(request, responseStub(), () => { calledNext = true; });
    assert.equal(calledNext, true);
    assert.deepEqual(queriedAssignment, { userId, accountStatus: "active" });
    assert.equal(request.hospital._id, hospitalId);
  } finally {
    HospitalStaff.findOne = originalStaffFindOne;
  }

  const originalFind = BloodRequest.find;
  const originalCountDocuments = BloodRequest.countDocuments;
  let requestFilter;
  BloodRequest.find = (filter) => {
    requestFilter = filter;
    const query = {
      populate() { return query; },
      sort() { return query; },
      skip() { return query; },
      limit() { return query; },
      lean: async () => [],
    };
    return query;
  };
  BloodRequest.countDocuments = async () => 0;
  try {
    await listHospitalRequests({
      hospital: { _id: hospitalId },
      query: { page: "1", limit: "20" },
    }, responseStub());
    assert.deepEqual(requestFilter, { hospitalId, isDemo: { $ne: true } });
  } finally {
    BloodRequest.find = originalFind;
    BloodRequest.countDocuments = originalCountDocuments;
  }
});

test("admin creates a bcrypt-protected pending hospital account for document submission", async () => {
  const originals = {
    startSession: mongoose.startSession,
    userExists: User.exists,
    userCreate: User.create,
    hospitalCreate: Hospital.create,
    staffCreate: HospitalStaff.create,
    auditCreate: AdminAuditEvent.create,
  };
  let createdUser;
  let createdHospital;
  let createdStaff;
  const session = {
    withTransaction: async (operation) => operation(),
    endSession: async () => {},
  };
  mongoose.startSession = async () => session;
  User.exists = () => ({ session: async () => null });
  User.create = async ([record]) => {
    createdUser = { ...record, _id: userId, createdAt: new Date() };
    return [createdUser];
  };
  Hospital.create = async ([record]) => {
    createdHospital = { ...record, _id: hospitalId, createdAt: new Date() };
    return [createdHospital];
  };
  HospitalStaff.create = async ([record]) => {
    createdStaff = record;
    return [record];
  };
  AdminAuditEvent.create = async () => [{}];

  const response = responseStub();
  try {
    await createHospitalAccount({
      user: { _id: adminId },
      body: {
        hospitalName: "Verified Test Hospital",
        email: "hospital@example.test",
        phone: "+1 555 010 0100",
        address: "100 Test Street",
        city: "Mysuru",
        password,
      },
    }, response);
    assert.equal(response.statusCode, 201);
    assert.equal(createdUser.role, "hospital");
    assert.equal(await bcrypt.compare(password, createdUser.passwordHash), true);
    assert.equal(createdHospital.verificationStatus, "pending");
    assert.equal(createdHospital.officialEmail, "hospital@example.test");
    assert.equal(createdHospital.isActive, true);
    assert.equal(createdHospital.legacyOrganization, userId);
    assert.equal(createdStaff.accountStatus, "active");
    assert.deepEqual(response.body.account.email, "hospital@example.test");
    assert.equal(response.body.account.passwordHash, undefined);

    createdUser.tokenVersion = 0;
    createdUser.comparePassword = (candidate) => bcrypt.compare(candidate, createdUser.passwordHash);
    createdUser.toJSON = () => ({
      id: userId,
      fullName: createdUser.fullName,
      email: createdUser.email,
      role: createdUser.role,
      isActive: createdUser.isActive,
      verificationStatus: createdUser.verificationStatus,
    });
    const hospitalLogin = await invokeLogin(createdUser, "hospital", {
      permissions: createdStaff.permissions,
      hospitalId: {
        _id: hospitalId,
        hospitalName: createdHospital.hospitalName,
        isActive: true,
        verificationStatus: "pending",
      },
    });
    assert.equal(hospitalLogin.statusCode, 200);
    assert.equal(hospitalLogin.body.user.role, "hospital");
    assert.equal(hospitalLogin.body.user.hospitalStaff.verificationStatus, "pending");
  } finally {
    mongoose.startSession = originals.startSession;
    User.exists = originals.userExists;
    User.create = originals.userCreate;
    Hospital.create = originals.hospitalCreate;
    HospitalStaff.create = originals.staffCreate;
    AdminAuditEvent.create = originals.auditCreate;
  }
});

test("admin can deactivate and reactivate a hospital account", async () => {
  const originals = {
    startSession: mongoose.startSession,
    userFindOne: User.findOne,
    hospitalFindOne: Hospital.findOne,
    staffFindOne: HospitalStaff.findOne,
    auditCreate: AdminAuditEvent.create,
  };
  const session = {
    withTransaction: async (operation) => operation(),
    endSession: async () => {},
  };
  const user = {
    _id: userId,
    email: "hospital@example.test",
    fullName: "Verified Test Hospital",
    organizationName: "Verified Test Hospital",
    role: "hospital",
    isActive: true,
    tokenVersion: 0,
    async save() {},
  };
  const hospital = {
    _id: hospitalId,
    hospitalName: "Verified Test Hospital",
    isActive: true,
    verificationStatus: "verified",
    async save() {},
  };
  const staff = {
    accountStatus: "active",
    async save() {},
  };
  mongoose.startSession = async () => session;
  User.findOne = () => ({
    select() { return this; },
    session: async () => user,
  });
  Hospital.findOne = () => ({ session: async () => hospital });
  HospitalStaff.findOne = () => ({ session: async () => staff });
  AdminAuditEvent.create = async () => [{}];

  const response = responseStub();
  try {
    await updateHospitalAccount({
      params: { id: userId },
      user: { _id: adminId },
      body: { isActive: false },
    }, response);
    assert.equal(user.isActive, false);
    assert.equal(hospital.isActive, false);
    assert.equal(staff.accountStatus, "suspended");
    assert.equal(user.tokenVersion, 1);
    assert.equal(response.body.account.isActive, false);

    const reactivationResponse = responseStub();
    await updateHospitalAccount({
      params: { id: userId },
      user: { _id: adminId },
      body: { isActive: true },
    }, reactivationResponse);
    assert.equal(user.isActive, true);
    assert.equal(hospital.isActive, true);
    assert.equal(staff.accountStatus, "active");
    assert.equal(user.tokenVersion, 2);
    assert.equal(reactivationResponse.body.account.isActive, true);
  } finally {
    mongoose.startSession = originals.startSession;
    User.findOne = originals.userFindOne;
    Hospital.findOne = originals.hospitalFindOne;
    HospitalStaff.findOne = originals.staffFindOne;
    AdminAuditEvent.create = originals.auditCreate;
  }
});
