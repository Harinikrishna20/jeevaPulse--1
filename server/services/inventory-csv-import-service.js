const { BloodInventory } = require("../models/BloodInventory");
const { components } = require("../models/BloodRequest");
const { bloodGroups } = require("../models/User");
const AppError = require("../utils/app-error");

const MAX_INVENTORY_IMPORT_ROWS = 100;
const expectedHeaders = [
  "batch id",
  "blood group",
  "component",
  "collection date",
  "expiry date",
  "units received",
];
const expectedHeaderText = "Batch ID, Blood group, Component, Collection date, Expiry date, Units received";

function parseCsvRecords(text) {
  if (typeof text !== "string" || text.trim() === "") {
    throw new AppError(400, "Provide CSV text to preview or import.");
  }
  const source = text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text;
  const records = [];
  let row = [];
  let field = "";
  let quoted = false;
  let afterQuote = false;
  let physicalLine = 1;
  let rowLine = 1;

  function finishRow() {
    row.push(field);
    if (row.some((value) => value.trim() !== "")) {
      records.push({ line: rowLine, cells: row });
    }
    row = [];
    field = "";
    afterQuote = false;
  }

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (quoted) {
      if (character === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
          afterQuote = true;
        }
      } else if (character === "\r" || character === "\n") {
        field += "\n";
        if (character === "\r" && source[index + 1] === "\n") {
          index += 1;
        }
        physicalLine += 1;
      } else {
        field += character;
      }
      continue;
    }

    if (afterQuote && character !== "," && character !== "\r" && character !== "\n") {
      throw new AppError(400, "CSV contains unexpected text after a quoted field.");
    }
    if (character === '"') {
      if (field.length !== 0) {
        throw new AppError(400, "CSV contains a quote in an unquoted field.");
      }
      quoted = true;
    } else if (character === ",") {
      row.push(field);
      field = "";
      afterQuote = false;
    } else if (character === "\r" || character === "\n") {
      finishRow();
      if (character === "\r" && source[index + 1] === "\n") {
        index += 1;
      }
      physicalLine += 1;
      rowLine = physicalLine;
    } else {
      field += character;
    }
  }

  if (quoted) {
    throw new AppError(400, "CSV contains an unclosed quoted field.");
  }
  if (field.length > 0 || row.length > 0) {
    finishRow();
  }
  return records;
}

function parseIsoDate(value) {
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  const dateTimePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?$/i;
  if (!datePattern.test(value) && !dateTimePattern.test(value)) {
    return null;
  }

  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const calendarDate = new Date(Date.UTC(year, month - 1, day));
  if (calendarDate.getUTCFullYear() !== year
    || calendarDate.getUTCMonth() !== month - 1
    || calendarDate.getUTCDate() !== day) {
    return null;
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function parseInventoryCsv(text, now = new Date()) {
  const records = parseCsvRecords(text);
  if (records.length < 2) {
    throw new AppError(400, "CSV must include the required header and at least one batch row.");
  }

  const headers = records[0].cells.map((cell) => cell.trim().toLowerCase());
  if (headers.length !== expectedHeaders.length
    || headers.some((header, index) => header !== expectedHeaders[index])) {
    throw new AppError(400, `CSV header must be exactly: ${expectedHeaderText}.`);
  }
  const rows = records.slice(1);
  if (rows.length > MAX_INVENTORY_IMPORT_ROWS) {
    throw new AppError(400, `CSV imports are limited to ${MAX_INVENTORY_IMPORT_ROWS} batch rows.`);
  }

  const batches = [];
  const errors = [];
  const seenBatchIds = new Set();
  for (const record of rows) {
    if (record.cells.length !== expectedHeaders.length) {
      errors.push({ row: record.line, message: `Expected ${expectedHeaders.length} columns.` });
      continue;
    }

    const [batchId, bloodGroup, component, collectionValue, expiryValue, quantityValue] =
      record.cells.map((cell) => cell.trim());
    const rowErrors = [];
    if (batchId.length < 2 || batchId.length > 80) {
      rowErrors.push("Batch ID must be 2 to 80 characters.");
    }
    if (!bloodGroups.includes(bloodGroup)) {
      rowErrors.push("Blood group is invalid.");
    }
    if (!components.includes(component)) {
      rowErrors.push("Component is invalid.");
    }
    const collectionDate = parseIsoDate(collectionValue);
    const expiryDate = parseIsoDate(expiryValue);
    if (!collectionDate || collectionDate > now) {
      rowErrors.push("Collection date must be a valid past date.");
    }
    if (!expiryDate || expiryDate <= now) {
      rowErrors.push("Expiry date must be a valid future date.");
    }
    if (collectionDate && expiryDate && expiryDate <= collectionDate) {
      rowErrors.push("Expiry date must be later than collection date.");
    }
    const quantity = Number(quantityValue);
    if (!/^\d+$/.test(quantityValue) || !Number.isInteger(quantity) || quantity < 1 || quantity > 10000) {
      rowErrors.push("Units received must be a whole number from 1 to 10000.");
    }
    if (seenBatchIds.has(batchId)) {
      rowErrors.push("Batch ID is repeated in this CSV.");
    }
    if (batchId) {
      seenBatchIds.add(batchId);
    }
    if (rowErrors.length > 0) {
      errors.push({ row: record.line, message: rowErrors.join(" ") });
      continue;
    }
    batches.push({
      row: record.line,
      batchId,
      bloodGroup,
      component,
      collectionDate,
      expiryDate,
      quantity,
    });
  }

  return { batches, errors };
}

async function previewInventoryCsv(text, organizationId, now = new Date()) {
  const preview = parseInventoryCsv(text, now);
  if (preview.batches.length === 0) {
    return preview;
  }

  const existingBatches = await BloodInventory.find({
    organization: organizationId,
    batchId: { $in: preview.batches.map((batch) => batch.batchId) },
  }).select("batchId").lean();
  const existingBatchIds = new Set(existingBatches.map((batch) => batch.batchId));
  const batches = [];
  const errors = [...preview.errors];
  for (const batch of preview.batches) {
    if (existingBatchIds.has(batch.batchId)) {
      errors.push({ row: batch.row, message: "Batch ID already exists in this organization." });
    } else {
      batches.push(batch);
    }
  }

  return { batches, errors };
}

module.exports = {
  MAX_INVENTORY_IMPORT_ROWS,
  parseInventoryCsv,
  previewInventoryCsv,
};
