const mongoose = require("mongoose");
const { BloodInventory } = require("../models/BloodInventory");
const { InventoryTransaction } = require("../models/InventoryTransaction");
const { BloodRequest } = require("../models/BloodRequest");
const { bloodGroups } = require("../models/User");
const { previewInventoryCsv } = require("../services/inventory-csv-import-service");
const {
  findInventoryAlerts,
  getExpiryAlertDays,
  getLowStockThreshold,
} = require("../services/inventory-alert-service");
const AppError = require("../utils/app-error");

const MAX_INVENTORY_EXPORT_ROWS = 10000;
const inventoryCsvHeaders = [
  "Organization",
  "Batch ID",
  "Blood group",
  "Component",
  "Collection date",
  "Expiry date",
  "Total units",
  "Available units",
  "Reserved units",
  "Issued units",
  "Transferred units",
  "Disposed units",
  "State",
  "Record type",
];

function inventoryState(item, now = new Date(), alertDays = getExpiryAlertDays()) {
  if (item.expiryDate <= now) {
    return "expired";
  }
  if (item.availableUnits + item.reservedUnits === 0) {
    return "depleted";
  }
  if (item.expiryDate <= new Date(now.getTime() + alertDays * 86400000)) {
    return "near_expiry";
  }
  return "available";
}

function serializeInventory(item) {
  const record = item.toObject ? item.toObject() : item;
  const organization = record.organization;
  const organizationIsPopulated = organization
    && (organization.organizationName !== undefined || organization.fullName !== undefined);
  return {
    id: record._id,
    organization: organizationIsPopulated
      ? {
        id: organization._id,
        name: organization.organizationName || organization.fullName,
        role: organization.role,
      }
      : organization?.toString() || null,
    batchId: record.batchId,
    bloodGroup: record.bloodGroup,
    component: record.component,
    collectionDate: record.collectionDate,
    expiryDate: record.expiryDate,
    totalUnits: record.totalUnits,
    availableUnits: record.availableUnits,
    reservedUnits: record.reservedUnits,
    issuedUnits: record.issuedUnits,
    transferredUnits: record.transferredUnits || 0,
    disposedUnits: record.disposedUnits,
    state: inventoryState(record),
    isDemo: Boolean(record.isDemo),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

function inventoryFilter(request) {
  const filter = { isDemo: { $ne: true } };
  if (request.user.role !== "admin") {
    filter.organization = request.user._id;
  } else if (request.query.organizationId) {
    filter.organization = new mongoose.Types.ObjectId(request.query.organizationId);
  }
  for (const field of ["bloodGroup", "component"]) {
    if (request.query[field]) {
      filter[field] = request.query[field];
    }
  }
  return filter;
}

function csvCell(value) {
  const text = value === null || value === undefined
    ? ""
    : value instanceof Date
      ? value.toISOString()
      : String(value);
  const safeText = typeof value === "string" && /^[\s\u0000-\u001f]*[=+\-@]/.test(text)
    ? `'${text}`
    : text;
  return `"${safeText.replace(/"/g, '""')}"`;
}

function serializeInventoryCsv(items, now = new Date()) {
  const rows = items.map((item) => {
    const organization = item.organization;
    return [
      organization?.organizationName || organization?.fullName || "",
      item.batchId,
      item.bloodGroup,
      item.component,
      item.collectionDate,
      item.expiryDate,
      item.totalUnits,
      item.availableUnits,
      item.reservedUnits,
      item.issuedUnits,
      item.transferredUnits || 0,
      item.disposedUnits,
      inventoryState(item, now),
      item.isDemo ? "FICTIONAL DEMO - NOT REAL STOCK" : "Operational record",
    ];
  });
  return [inventoryCsvHeaders, ...rows]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");
}

async function listInventory(request, response) {
  const page = Number(request.query.page) || 1;
  const limit = Number(request.query.limit) || 25;
  const filter = inventoryFilter(request);
  const [items, totalItems] = await Promise.all([
    BloodInventory.find(filter)
      .populate("organization", "organizationName fullName role")
      .sort({ expiryDate: 1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    BloodInventory.countDocuments(filter),
  ]);

  return response.json({
    items: items.map(serializeInventory),
    pagination: { page, limit, totalItems, totalPages: Math.ceil(totalItems / limit) },
  });
}

async function exportInventoryCsv(request, response) {
  const items = await BloodInventory.find(inventoryFilter(request))
    .populate("organization", "organizationName fullName")
    .sort({ expiryDate: 1, createdAt: -1 })
    .limit(MAX_INVENTORY_EXPORT_ROWS + 1)
    .lean();
  if (items.length > MAX_INVENTORY_EXPORT_ROWS) {
    throw new AppError(413, "Inventory export is limited to 10,000 batches. Apply filters and try again.");
  }

  return response
    .set("Content-Type", "text/csv; charset=utf-8")
    .set("Content-Disposition", 'attachment; filename="jeevapulse-inventory.csv"')
    .set("Cache-Control", "no-store")
    .send(`\uFEFF${serializeInventoryCsv(items)}`);
}

async function previewInventoryImport(request, response) {
  const preview = await previewInventoryCsv(request.body, request.user._id);
  return response.json(preview);
}

async function importInventoryCsv(request, response) {
  const preview = await previewInventoryCsv(request.body, request.user._id);
  if (preview.errors.length > 0) {
    throw new AppError(400, "Resolve all CSV preview errors before importing.");
  }
  if (preview.batches.length === 0) {
    throw new AppError(400, "CSV contains no importable batches.");
  }

  const session = await mongoose.startSession();
  let createdCount = 0;
  try {
    await session.withTransaction(async () => {
      const items = await BloodInventory.create(preview.batches.map((batch) => ({
        organization: request.user._id,
        batchId: batch.batchId,
        bloodGroup: batch.bloodGroup,
        component: batch.component,
        collectionDate: batch.collectionDate,
        expiryDate: batch.expiryDate,
        totalUnits: batch.quantity,
        availableUnits: batch.quantity,
        reservedUnits: 0,
        issuedUnits: 0,
        transferredUnits: 0,
        disposedUnits: 0,
      })), { session });

      await InventoryTransaction.create(items.map((item) => ({
        organization: request.user._id,
        inventoryItem: item._id,
        actor: request.user._id,
        type: "received",
        quantity: item.totalUnits,
        reference: item.batchId,
      })), { session });
      createdCount = items.length;
    });
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.batchId) {
      throw new AppError(409, "A batch ID was added after preview. Preview the CSV again.");
    }
    throw error;
  } finally {
    await session.endSession();
  }

  return response.status(201).json({ createdCount });
}

async function createInventoryBatch(request, response) {
  const data = request.body;
  const collectionDate = new Date(data.collectionDate);
  const expiryDate = new Date(data.expiryDate);
  const now = new Date();
  if (Number.isNaN(collectionDate.getTime()) || Number.isNaN(expiryDate.getTime())
    || collectionDate > now || expiryDate <= now || expiryDate <= collectionDate) {
    throw new AppError(400, "Collection date must be in the past and expiry must be a later future date");
  }

  const session = await mongoose.startSession();
  let created;
  try {
    await session.withTransaction(async () => {
      const [item] = await BloodInventory.create([{
        organization: request.user._id,
        batchId: data.batchId.trim(),
        bloodGroup: data.bloodGroup,
        component: data.component,
        collectionDate,
        expiryDate,
        totalUnits: data.quantity,
        availableUnits: data.quantity,
        reservedUnits: 0,
        issuedUnits: 0,
        transferredUnits: 0,
        disposedUnits: 0,
      }], { session });

      await InventoryTransaction.create([{
        organization: request.user._id,
        inventoryItem: item._id,
        actor: request.user._id,
        type: "received",
        quantity: data.quantity,
        reference: item.batchId,
      }], { session });
      created = item;
    });
  } finally {
    await session.endSession();
  }

  return response.status(201).json({ item: serializeInventory(created) });
}

async function getInventoryAlerts(request, response) {
  const filter = inventoryFilter(request);
  const now = new Date();
  const alerts = await findInventoryAlerts(filter, now);

  return response.json({
    thresholds: alerts.thresholds,
    nearExpiry: alerts.nearExpiry.map(serializeInventory),
    expired: alerts.expired.map(serializeInventory),
    lowStock: alerts.lowStock,
  });
}

async function recordInventoryTransaction(request, response) {
  const { type, quantity, requestId, reason } = request.body;
  const normalizedRequestId = requestId?.toLowerCase();
  const idempotencyKey = request.get("Idempotency-Key");
  const incrementByType = {
    reserve: {
      changes: { availableUnits: -quantity, reservedUnits: quantity },
      transactionType: "reserved",
      requiresUnexpired: true,
      requestStatuses: ["in_progress"],
    },
    release: {
      changes: { availableUnits: quantity, reservedUnits: -quantity },
      transactionType: "released",
      requestStatuses: ["in_progress", "cancelled", "fulfilled"],
    },
    issue: {
      changes: { reservedUnits: -quantity, issuedUnits: quantity },
      transactionType: "issued",
      requiresUnexpired: true,
      requestStatuses: ["in_progress"],
    },
    dispose: {
      changes: { availableUnits: -quantity, disposedUnits: quantity },
      transactionType: "disposed",
    },
  };
  const operation = incrementByType[type];
  if (!operation) {
    throw new AppError(400, "Choose reserve, release, issue, or dispose");
  }

  const matchesPreviousTransaction = (previous) => previous
    && previous.inventoryItem.toString() === request.params.id
    && previous.type === operation.transactionType
    && previous.quantity === quantity
    && (previous.request?.toString() || "") === (normalizedRequestId || "")
    && (previous.reason || "") === (reason?.trim() || "");

  const previous = await InventoryTransaction.findOne({
    organization: request.user._id,
    idempotencyKey,
  });
  if (previous) {
    if (!matchesPreviousTransaction(previous)) {
      throw new AppError(409, "Idempotency-Key was already used for a different inventory action");
    }
    const item = await BloodInventory.findOne({
      _id: request.params.id,
      organization: request.user._id,
    }).populate("organization", "organizationName fullName role");
    if (!item) {
      throw new AppError(404, "Inventory batch not found");
    }
    return response.json({ item: serializeInventory(item) });
  }

  const session = await mongoose.startSession();
  let updated;
  try {
    try {
      await session.withTransaction(async () => {
        if (operation.requestStatuses) {
          const bloodRequest = await BloodRequest.findOneAndUpdate(
            { _id: normalizedRequestId, status: { $in: operation.requestStatuses } },
            { $inc: { inventoryRevision: 1 } },
            { new: true, session, timestamps: false },
          );
          if (!bloodRequest) {
            throw new AppError(409, "Stock actions require an approved request in a valid status");
          }
        }

        const stockFilter = {
          _id: request.params.id,
          organization: request.user._id,
        };
        if (operation.requiresUnexpired) {
          stockFilter.expiryDate = { $gt: new Date() };
        }
        const quantityField = type === "reserve" || type === "dispose"
          ? "availableUnits"
          : "reservedUnits";
        stockFilter[quantityField] = { $gte: quantity };

        updated = await BloodInventory.findOneAndUpdate(
          stockFilter,
          { $inc: operation.changes },
          { new: true, runValidators: true, session },
        );
        if (!updated) {
          throw new AppError(409, type === "reserve" || type === "issue"
            ? "Insufficient eligible stock, or the batch has expired"
            : "Insufficient stock in the required inventory state");
        }

        if (type === "release" || type === "issue") {
          const [requestReservation] = await InventoryTransaction.aggregate([
            {
              $match: {
                organization: request.user._id,
                inventoryItem: updated._id,
                request: new mongoose.Types.ObjectId(normalizedRequestId),
                type: { $in: ["reserved", "released", "issued"] },
              },
            },
            {
              $group: {
                _id: null,
                reserved: { $sum: { $cond: [{ $eq: ["$type", "reserved"] }, "$quantity", 0] } },
                released: { $sum: { $cond: [{ $eq: ["$type", "released"] }, "$quantity", 0] } },
                issued: { $sum: { $cond: [{ $eq: ["$type", "issued"] }, "$quantity", 0] } },
              },
            },
          ]).session(session);
          const remainingForRequest = (requestReservation?.reserved || 0)
            - (requestReservation?.released || 0)
            - (requestReservation?.issued || 0);
          if (remainingForRequest < quantity) {
            throw new AppError(409, "This request does not have enough reserved units in this batch");
          }
        }

        await InventoryTransaction.create([{
          organization: request.user._id,
          inventoryItem: updated._id,
          request: normalizedRequestId,
          actor: request.user._id,
          type: operation.transactionType,
          quantity,
          reason: reason?.trim(),
          idempotencyKey,
        }], { session });
      });
    } catch (error) {
      if (error.code !== 11000 || !error.keyPattern?.idempotencyKey) {
        throw error;
      }

      const committedTransaction = await InventoryTransaction.findOne({
        organization: request.user._id,
        idempotencyKey,
      });
      if (!matchesPreviousTransaction(committedTransaction)) {
        throw new AppError(409, "Idempotency-Key was already used for a different inventory action");
      }
      updated = await BloodInventory.findOne({
        _id: request.params.id,
        organization: request.user._id,
      }).populate("organization", "organizationName fullName role");
      if (!updated) {
        throw new AppError(404, "Inventory batch not found");
      }
    }
  } finally {
    await session.endSession();
  }

  return response.json({ item: serializeInventory(updated) });
}

async function listInventoryTransactions(request, response) {
  const page = Number(request.query.page) || 1;
  const limit = Number(request.query.limit) || 50;
  const filter = { inventoryItem: request.params.id };
  if (request.user.role !== "admin") {
    filter.organization = request.user._id;
  }
  const inventoryExists = await BloodInventory.exists({
    _id: request.params.id,
    ...(request.user.role === "admin" ? {} : { organization: request.user._id }),
  });
  if (!inventoryExists) {
    throw new AppError(404, "Inventory batch not found");
  }

  const [items, totalItems] = await Promise.all([
    InventoryTransaction.find(filter)
      .populate("actor", "fullName role")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    InventoryTransaction.countDocuments(filter),
  ]);

  return response.json({
    items: items.map((item) => ({
      id: item._id,
      type: item.type,
      quantity: item.quantity,
      requestId: item.request || null,
      transferId: item.transfer || null,
      reference: item.reference || null,
      reason: item.reason || null,
      isDemo: Boolean(item.isDemo),
      actor: item.actor ? { id: item.actor._id, name: item.actor.fullName, role: item.actor.role } : null,
      createdAt: item.createdAt,
    })),
    pagination: { page, limit, totalItems, totalPages: Math.ceil(totalItems / limit) },
  });
}

module.exports = {
  createInventoryBatch,
  exportInventoryCsv,
  getExpiryAlertDays,
  getInventoryAlerts,
  getLowStockThreshold,
  importInventoryCsv,
  inventoryState,
  listInventory,
  listInventoryTransactions,
  previewInventoryImport,
  recordInventoryTransaction,
  serializeInventory,
  serializeInventoryCsv,
};
