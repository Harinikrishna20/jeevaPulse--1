const assert = require("node:assert/strict");
const test = require("node:test");
const { BloodInventory } = require("../models/BloodInventory");
const {
  exportInventoryCsv,
  inventoryState,
  serializeInventoryCsv,
} = require("../controllers/inventory-controller");

test("inventory state distinguishes expired, near-expiry, depleted, and available stock", () => {
  const now = new Date("2026-01-01T00:00:00.000Z");
  const item = {
    availableUnits: 3,
    reservedUnits: 0,
    expiryDate: new Date("2026-01-20T00:00:00.000Z"),
  };

  assert.equal(inventoryState(item, now, 30), "near_expiry");
  assert.equal(inventoryState({ ...item, expiryDate: new Date("2025-12-31T23:59:59.000Z") }, now, 30), "expired");
  assert.equal(inventoryState({ ...item, availableUnits: 0, reservedUnits: 0 }, now, 30), "depleted");
  assert.equal(inventoryState({ ...item, expiryDate: new Date("2026-03-01T00:00:00.000Z") }, now, 30), "available");
});

test("inventory schema rejects batches with no available units or invalid component", async () => {
  const item = new BloodInventory({
    organization: "507f1f77bcf86cd799439011",
    batchId: "BATCH-42",
    bloodGroup: "O+",
    component: "unknown",
    collectionDate: new Date("2026-01-01T00:00:00.000Z"),
    expiryDate: new Date("2026-02-01T00:00:00.000Z"),
    totalUnits: 0,
    availableUnits: 0,
  });

  await assert.rejects(item.validate(), (error) => Boolean(error.errors.component && error.errors.totalUnits));
});

test("inventory batches start with no units transferred out", () => {
  const item = new BloodInventory({
    organization: "507f1f77bcf86cd799439011",
    batchId: "BATCH-43",
    bloodGroup: "O+",
    component: "whole_blood",
    collectionDate: new Date("2026-01-01T00:00:00.000Z"),
    expiryDate: new Date("2026-02-01T00:00:00.000Z"),
    totalUnits: 4,
    availableUnits: 4,
  });

  assert.equal(item.transferredUnits, 0);
});

test("inventory CSV quotes fields and neutralizes spreadsheet formulas", () => {
  const csv = serializeInventoryCsv([{
    organization: { organizationName: "North, Central Hospital" },
    batchId: '=HYPERLINK("https://example.invalid","open")',
    bloodGroup: "O+",
    component: "whole_blood",
    collectionDate: new Date("2026-01-01T00:00:00.000Z"),
    expiryDate: new Date("2027-01-01T00:00:00.000Z"),
    totalUnits: 4,
    availableUnits: 3,
    reservedUnits: 1,
    issuedUnits: 0,
    transferredUnits: 0,
    disposedUnits: 0,
  }], new Date("2026-06-01T00:00:00.000Z"));

  assert.match(csv, /"North, Central Hospital"/);
  assert.match(csv, /"'=HYPERLINK\(""https:\/\/example\.invalid"",""open""\)"/);
  assert.match(csv, /"2026-01-01T00:00:00\.000Z"/);
});

test("inventory CSV export retains organization scoping and returns attachment headers", async () => {
  const originalFind = BloodInventory.find;
  const organizationId = "507f1f77bcf86cd799439011";
  const inventoryItem = {
    organization: { organizationName: "City Blood Bank" },
    batchId: "BATCH-55",
    bloodGroup: "A+",
    component: "plasma",
    collectionDate: new Date("2026-01-01T00:00:00.000Z"),
    expiryDate: new Date("2027-01-01T00:00:00.000Z"),
    totalUnits: 4,
    availableUnits: 4,
    reservedUnits: 0,
    issuedUnits: 0,
    transferredUnits: 0,
    disposedUnits: 0,
  };
  let queryFilter;
  const headers = {};
  let body;
  BloodInventory.find = (filter) => {
    queryFilter = filter;
    const query = {
      populate() {
        return query;
      },
      sort() {
        return query;
      },
      limit() {
        return query;
      },
      lean: async () => [inventoryItem],
    };
    return query;
  };

  try {
    await exportInventoryCsv({
      user: { role: "hospital", _id: organizationId },
      query: { bloodGroup: "A+" },
    }, {
      set(name, value) {
        headers[name] = value;
        return this;
      },
      send(value) {
        body = value;
        return this;
      },
    });
  } finally {
    BloodInventory.find = originalFind;
  }

  assert.deepEqual(queryFilter, {
    isDemo: { $ne: true },
    organization: organizationId,
    bloodGroup: "A+",
  });
  assert.equal(headers["Content-Type"], "text/csv; charset=utf-8");
  assert.match(headers["Content-Disposition"], /attachment; filename="jeevapulse-inventory\.csv"/);
  assert.equal(headers["Cache-Control"], "no-store");
  assert.match(body, /BATCH-55/);
  assert.doesNotMatch(body, /patientReference|requester/i);
});

test("inventory CSV export rejects more than 10,000 rows", async () => {
  const originalFind = BloodInventory.find;
  BloodInventory.find = () => {
    const query = {
      populate() {
        return query;
      },
      sort() {
        return query;
      },
      limit(value) {
        assert.equal(value, 10001);
        return query;
      },
      lean: async () => Array.from({ length: 10001 }, () => ({})),
    };
    return query;
  };

  try {
    await assert.rejects(exportInventoryCsv({
      user: { role: "admin", _id: "507f1f77bcf86cd799439011" },
      query: {},
    }, {}), (error) => error.statusCode === 413);
  } finally {
    BloodInventory.find = originalFind;
  }
});
