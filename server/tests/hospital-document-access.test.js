const assert = require("node:assert/strict");
const test = require("node:test");
const { HospitalStaff } = require("../models/HospitalStaff");
const { HospitalVerificationDocument } = require("../models/HospitalVerificationDocument");
const { authorizeRoles } = require("../middleware/authorize");
const { requireHospitalDocumentAccess } = require("../middleware/require-hospital-document-access");
const { requireHospitalStaff } = require("../middleware/require-hospital-staff");
const { downloadOwnHospitalDocument } = require("../controllers/hospital-document-controller");

const userId = "507f1f77bcf86cd799439011";
const hospitalId = "507f1f77bcf86cd799439012";
const documentId = "507f1f77bcf86cd799439013";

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

test("pending hospital accounts can access only their document workspace", async (t) => {
  const originalFindOne = HospitalStaff.findOne;
  let queried;
  HospitalStaff.findOne = (filter) => {
    queried = filter;
    return {
      populate: async () => ({
        hospitalId: { _id: hospitalId, isActive: true, verificationStatus: "pending" },
        permissions: [],
      }),
    };
  };
  t.after(() => {
    HospitalStaff.findOne = originalFindOne;
  });

  const request = { user: { _id: userId, role: "hospital" } };
  let calledNext = false;
  await requireHospitalDocumentAccess(request, responseStub(), () => { calledNext = true; });
  assert.deepEqual(queried, { userId, accountStatus: "active" });
  assert.equal(request.hospital._id, hospitalId);
  assert.equal(calledNext, true);

  const denied = responseStub();
  let requestToolsNext = false;
  await requireHospitalStaff("requests:read")(
    { user: request.user },
    denied,
    () => { requestToolsNext = true; },
  );
  assert.equal(denied.statusCode, 403);
  assert.equal(requestToolsNext, false);
});

test("users and hospitals cannot pass admin document access checks", () => {
  const middleware = authorizeRoles("admin");
  const response = responseStub();
  let calledNext = false;
  middleware({ user: { role: "user" } }, response, () => { calledNext = true; });
  assert.equal(response.statusCode, 403);
  assert.equal(calledNext, false);
  middleware({ user: { role: "hospital" } }, response, () => { calledNext = true; });
  assert.equal(response.statusCode, 403);
  assert.equal(calledNext, false);
});

test("hospital document download always scopes metadata lookup to the assigned hospital", async (t) => {
  const originalFindOne = HospitalVerificationDocument.findOne;
  let lookup;
  HospitalVerificationDocument.findOne = (filter) => ({
    lean: async () => {
      lookup = filter;
      return null;
    },
  });
  t.after(() => {
    HospitalVerificationDocument.findOne = originalFindOne;
  });

  await assert.rejects(downloadOwnHospitalDocument({
    hospital: { _id: hospitalId },
    params: { documentId },
  }, {}), (error) => error.statusCode === 404);
  assert.deepEqual(lookup, { _id: documentId, hospitalId });
});
