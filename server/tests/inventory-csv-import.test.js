const assert = require("node:assert/strict");
const test = require("node:test");
const mongoose = require("mongoose");
const { BloodInventory } = require("../models/BloodInventory");
const { InventoryTransaction } = require("../models/InventoryTransaction");
const { importInventoryCsv, previewInventoryImport } = require("../controllers/inventory-controller");
const {
  MAX_INVENTORY_IMPORT_ROWS,
  parseInventoryCsv,
  previewInventoryCsv,
} = require("../services/inventory-csv-import-service");

const organizationId = "507f1f77bcf86cd799439011";
const csvHeader = "Batch ID,Blood group,Component,Collection date,Expiry date,Units received";
const validRow = "BATCH-1,O+,whole_blood,2026-01-01,2027-01-01,4";
const previewDate = new Date("2026-06-01T00:00:00.000Z");

test("inventory CSV parser accepts BOM, CRLF, and correctly escaped quoted fields", () => {
  const parsed = parseInventoryCsv(
    `\uFEFF${csvHeader}\r\n"Batch, ""A""",O+,whole_blood,2026-01-01,2027-01-01,4\r\n`,
    previewDate,
  );

  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.batches[0].batchId, 'Batch, "A"');
  assert.equal(parsed.batches[0].quantity, 4);
  assert.equal(parsed.batches[0].row, 2);
});

test("inventory CSV parser rejects malformed quotes and invalid rows", () => {
  assert.throws(
    () => parseInventoryCsv(`${csvHeader}\n"BATCH-1,O+,whole_blood,2026-01-01,2027-01-01,4`, previewDate),
    (error) => error.statusCode === 400,
  );

  const parsed = parseInventoryCsv(
    `${csvHeader}\nBATCH-1,X+,whole_blood,2026-02-31,2027-01-01,0`,
    previewDate,
  );
  assert.equal(parsed.batches.length, 0);
  assert.equal(parsed.errors.length, 1);
  assert.match(parsed.errors[0].message, /Blood group is invalid/);
  assert.match(parsed.errors[0].message, /Collection date must be a valid past date/);
  assert.match(parsed.errors[0].message, /Units received must be a whole number/);
});

test("inventory CSV parser rejects duplicate batch IDs and imports over the row limit", () => {
  const duplicate = parseInventoryCsv(`${csvHeader}\n${validRow}\n${validRow}`, previewDate);
  assert.equal(duplicate.batches.length, 1);
  assert.match(duplicate.errors[0].message, /repeated in this CSV/);

  const rows = Array.from({ length: MAX_INVENTORY_IMPORT_ROWS + 1 }, (_value, index) =>
    `BATCH-${index + 1},O+,whole_blood,2026-01-01,2027-01-01,1`);
  assert.throws(
    () => parseInventoryCsv(`${csvHeader}\n${rows.join("\n")}`, previewDate),
    (error) => error.statusCode === 400 && /limited to 100/.test(error.message),
  );
});

test("inventory import preview checks duplicates within the requesting organization", async () => {
  const originalFind = BloodInventory.find;
  let filter;
  BloodInventory.find = (query) => {
    filter = query;
    return {
      select() {
        return {
          lean: async () => [{ batchId: "BATCH-1" }],
        };
      },
    };
  };

  try {
    const preview = await previewInventoryCsv(`${csvHeader}\n${validRow}`, organizationId, previewDate);
    assert.deepEqual(filter, {
      organization: organizationId,
      batchId: { $in: ["BATCH-1"] },
    });
    assert.equal(preview.batches.length, 0);
    assert.deepEqual(preview.errors, [{
      row: 2,
      message: "Batch ID already exists in this organization.",
    }]);
  } finally {
    BloodInventory.find = originalFind;
  }
});

test("inventory import preview does not write and confirmation imports all rows transactionally", async () => {
  const originalFind = BloodInventory.find;
  const originalInventoryCreate = BloodInventory.create;
  const originalTransactionCreate = InventoryTransaction.create;
  const originalStartSession = mongoose.startSession;
  const session = {
    async withTransaction(operation) {
      await operation();
    },
    async endSession() {},
  };
  const createdItems = [];
  let transactionEntries = [];
  let responseBody;
  let responseStatus = 200;
  BloodInventory.find = () => ({
    select() {
      return {
        lean: async () => [],
      };
    },
  });
  BloodInventory.create = async (documents, options) => {
    assert.equal(options.session, session);
    return documents.map((document, index) => {
      const item = { ...document, _id: `inventory-${index}` };
      createdItems.push(item);
      return item;
    });
  };
  InventoryTransaction.create = async (documents, options) => {
    assert.equal(options.session, session);
    transactionEntries = documents;
  };
  mongoose.startSession = async () => session;
  const request = {
    user: { _id: organizationId },
    body: `${csvHeader}\n${validRow}\nBATCH-2,A-,plasma,2026-02-01,2027-02-01,2`,
  };

  try {
    await previewInventoryImport(request, {
      json(value) {
        responseBody = value;
      },
    });
    assert.equal(responseBody.batches.length, 2);
    assert.equal(createdItems.length, 0);

    await importInventoryCsv(request, {
      status(value) {
        responseStatus = value;
        return this;
      },
      json(value) {
        responseBody = value;
      },
    });
  } finally {
    BloodInventory.find = originalFind;
    BloodInventory.create = originalInventoryCreate;
    InventoryTransaction.create = originalTransactionCreate;
    mongoose.startSession = originalStartSession;
  }

  assert.equal(responseStatus, 201);
  assert.equal(responseBody.createdCount, 2);
  assert.equal(createdItems.length, 2);
  assert.equal(transactionEntries.length, 2);
  assert.ok(transactionEntries.every((entry) => entry.type === "received"));
});
