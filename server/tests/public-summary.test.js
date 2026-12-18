const assert = require("node:assert/strict");
const test = require("node:test");
const {
  activityItem,
  availableDonorCountPipeline,
  buildRecentActivity,
} = require("../controllers/public-summary-controller");

test("available donor aggregates exclude demo profiles and inactive or demo accounts", () => {
  const pipeline = availableDonorCountPipeline("users");

  assert.deepEqual(pipeline[0], {
    $match: { isDemo: { $ne: true }, availability: "available" },
  });
  assert.deepEqual(pipeline[1].$lookup, {
    from: "users",
    localField: "user",
    foreignField: "_id",
    as: "account",
  });
  assert.deepEqual(pipeline[3].$match, {
    "account.role": { $in: ["user", "donor", "requester", "volunteer"] },
    "account.isActive": true,
    "account.isDemo": { $ne: true },
  });
});

test("public activity uses generic labels, chronological ordering, and no identities", () => {
  const feed = buildRecentActivity({
    donors: [{ fullName: "Private Donor", createdAt: new Date("2026-01-01T00:00:00Z") }],
    requests: [{ city: "Private City", createdAt: new Date("2026-01-03T00:00:00Z") }],
    responses: [{ donorName: "Private Responder", occurredAt: new Date("2026-01-05T00:00:00Z") }],
    fulfilledRequests: [{ updatedAt: new Date("2026-01-04T00:00:00Z") }],
    donations: [{ reviewedAt: new Date("2026-01-02T00:00:00Z") }],
  });

  assert.deepEqual(feed.map((item) => item.type), [
    "donor_responded",
    "request_fulfilled",
    "request_created",
    "donation_confirmed",
    "donor_registered",
  ]);
  assert.equal(JSON.stringify(feed).includes("Private"), false);
  assert.equal(activityItem("unknown", new Date()), null);
});
