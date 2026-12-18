const assert = require("node:assert/strict");
const test = require("node:test");
const {
  getCompatibilityExplanation,
  getCompatibleDonorGroups,
  isCompatibleDonorGroup,
} = require("../utils/blood-compatibility");
const { buildCompatibleDonorPipeline } = require("../services/blood-compatibility-service");

const compatibilityCases = [
  ["A+", ["A+", "A-", "O+", "O-"]],
  ["A-", ["A-", "O-"]],
  ["B+", ["B+", "B-", "O+", "O-"]],
  ["B-", ["B-", "O-"]],
  ["AB+", ["AB+", "A+", "A-", "B+", "B-", "AB-", "O+", "O-"]],
  ["AB-", ["AB-", "A-", "B-", "O-"]],
  ["O+", ["O+", "O-"]],
  ["O-", ["O-"]],
];

test("blood compatibility rules cover all recipient blood groups with the exact group first", () => {
  for (const [recipientGroup, expectedDonorGroups] of compatibilityCases) {
    assert.deepEqual(getCompatibleDonorGroups(recipientGroup), expectedDonorGroups);
    assert.equal(isCompatibleDonorGroup(recipientGroup, recipientGroup), true);
    assert.equal(getCompatibilityExplanation(recipientGroup, recipientGroup).includes("matches"), true);
  }
  assert.deepEqual(getCompatibleDonorGroups("unknown"), []);
  assert.equal(isCompatibleDonorGroup("A+", "B+"), false);
  assert.equal(getCompatibilityExplanation("A+", "B+"), null);
});

test("donor match query filters by availability, opt-in, blood group, location, and active account", () => {
  const pipeline = buildCompatibleDonorPipeline({
    recipientBloodGroup: "A+",
    compatibleGroups: getCompatibleDonorGroups("A+"),
    city: "Pune",
    requesterId: "507f1f77bcf86cd799439011",
    userCollection: "users",
  });

  assert.deepEqual(pipeline[0].$match, {
    availability: "available",
    shareInMatchDirectory: true,
    isDemo: { $ne: true },
  });
  assert.equal(pipeline[1].$lookup.from, "users");
  assert.deepEqual(pipeline[3].$match["account.bloodGroup"], {
    $in: ["A+", "A-", "O+", "O-"],
  });
  assert.deepEqual(pipeline[3].$match["account.city"], {
    $regex: "^Pune$",
    $options: "i",
  });
  assert.deepEqual(pipeline[3].$match["account.role"], {
    $in: ["user", "donor", "requester", "volunteer"],
  });
  assert.equal(pipeline[5].$sort.compatibilityOrder, 1);
  assert.equal(pipeline[6].$facet.items[0].$limit, 100);
  assert.deepEqual(pipeline[6].$facet.total, [{ $count: "count" }]);
});

test("donor match query escapes location regex characters and excludes requester", () => {
  const pipeline = buildCompatibleDonorPipeline({
    recipientBloodGroup: "O-",
    compatibleGroups: ["O-"],
    city: "A+B (North)",
    requesterId: "507f1f77bcf86cd799439011",
    userCollection: "users",
  });

  assert.deepEqual(pipeline[3].$match["account._id"], {
    $ne: "507f1f77bcf86cd799439011",
  });
  assert.equal(pipeline[3].$match["account.city"].$regex, "^A\\+B \\(North\\)$");
});
