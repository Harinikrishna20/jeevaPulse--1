const mongoose = require("mongoose");
const { BloodInventory } = require("../models/BloodInventory");
const { InventoryTransaction } = require("../models/InventoryTransaction");
const { InventoryTransfer } = require("../models/InventoryTransfer");
const { User } = require("../models/User");
const {
  createUserNotifications,
  notifyEmailAfterAction,
} = require("../services/notification-service");
const AppError = require("../utils/app-error");

const organizationRoles = ["hospital", "blood_bank"];

function organizationSummary(organization) {
  if (!organization) {
    return null;
  }
  if (!organization._id) {
    return { id: organization.toString() };
  }
  return {
    id: organization._id,
    name: organization.organizationName || organization.fullName,
    role: organization.role,
    city: organization.city || null,
  };
}

function serializeTransfer(transfer) {
  const record = transfer.toObject ? transfer.toObject() : transfer;
  return {
    id: record._id,
    sourceOrganization: organizationSummary(record.sourceOrganization),
    destinationOrganization: organizationSummary(record.destinationOrganization),
    batchId: record.batchId,
    destinationBatchId: record.destinationBatchId || null,
    bloodGroup: record.bloodGroup,
    component: record.component,
    collectionDate: record.collectionDate,
    expiryDate: record.expiryDate,
    quantity: record.quantity,
    status: record.status,
    statusHistory: (record.statusHistory || []).map((entry) => ({
      status: entry.status,
      actor: organizationSummary(entry.actor),
      note: entry.note || null,
      changedAt: entry.changedAt,
    })),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

function populatedTransferQuery(query) {
  return query
    .populate("sourceOrganization", "organizationName fullName role city")
    .populate("destinationOrganization", "organizationName fullName role city")
    .populate("statusHistory.actor", "fullName role");
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function listOrganizations(request, response) {
  const search = request.query.search?.trim();
  if (!search || search.length < 2) {
    return response.json({ items: [] });
  }

  const organizations = await User.find({
    _id: { $ne: request.user._id },
    role: { $in: organizationRoles },
    verificationStatus: "verified",
    isActive: true,
    organizationName: { $regex: escapeRegex(search), $options: "i" },
  })
    .select("organizationName role city")
    .sort({ organizationName: 1 })
    .limit(20)
    .lean();

  return response.json({
    items: organizations.map((organization) => ({
      id: organization._id,
      name: organization.organizationName,
      role: organization.role,
      city: organization.city || null,
    })),
  });
}

async function listTransfers(request, response) {
  const page = Number(request.query.page) || 1;
  const limit = Number(request.query.limit) || 25;
  const organizationId = request.user._id;
  const filter = request.query.direction === "incoming"
    ? { destinationOrganization: organizationId }
    : request.query.direction === "outgoing"
      ? { sourceOrganization: organizationId }
      : {
        $or: [
          { sourceOrganization: organizationId },
          { destinationOrganization: organizationId },
        ],
      };

  const [transfers, totalItems] = await Promise.all([
    populatedTransferQuery(InventoryTransfer.find(filter))
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    InventoryTransfer.countDocuments(filter),
  ]);

  return response.json({
    items: transfers.map(serializeTransfer),
    pagination: { page, limit, totalItems, totalPages: Math.ceil(totalItems / limit) },
  });
}

function transferMatchesRequest(transfer, { destinationOrganizationId, inventoryItemId, quantity, note }) {
  return transfer
    && transfer.destinationOrganization.toString() === destinationOrganizationId
    && transfer.inventoryItem.toString() === inventoryItemId
    && transfer.quantity === quantity
    && (transfer.statusHistory[0]?.note || "") === (note || "");
}

async function findIdempotentTransfer(request, idempotencyKey, input) {
  const transfer = await InventoryTransfer.findOne({
    sourceOrganization: request.user._id,
    idempotencyKey,
  });
  if (!transfer) {
    return null;
  }
  if (!transferMatchesRequest(transfer, input)) {
    throw new AppError(409, "Idempotency-Key was already used for a different transfer");
  }
  return transfer;
}

async function createTransfer(request, response) {
  const destinationOrganizationId = request.body.destinationOrganizationId.toLowerCase();
  const inventoryItemId = request.body.inventoryItemId.toLowerCase();
  const { quantity } = request.body;
  const note = request.body.note?.trim();
  const idempotencyKey = request.get("Idempotency-Key").toLowerCase();
  const input = { destinationOrganizationId, inventoryItemId, quantity, note: note || "" };

  if (destinationOrganizationId === request.user._id.toString()) {
    throw new AppError(400, "Choose a different destination organization");
  }

  const existing = await findIdempotentTransfer(request, idempotencyKey, input);
  if (existing) {
    const populated = await populatedTransferQuery(InventoryTransfer.findById(existing._id));
    return response.json({ transfer: serializeTransfer(populated) });
  }

  const session = await mongoose.startSession();
  let created;
  let notificationsToEmail = [];
  let wasExisting = false;
  try {
    await session.withTransaction(async () => {
      const destination = await User.findOne({
        _id: destinationOrganizationId,
        role: { $in: organizationRoles },
        verificationStatus: "verified",
        isActive: true,
      }).session(session);
      if (!destination) {
        throw new AppError(404, "Verified destination organization not found");
      }

      const sourceItem = await BloodInventory.findOneAndUpdate(
        {
          _id: inventoryItemId,
          organization: request.user._id,
          expiryDate: { $gt: new Date() },
          availableUnits: { $gte: quantity },
        },
        { $inc: { availableUnits: -quantity, reservedUnits: quantity } },
        { new: true, session },
      );
      if (!sourceItem) {
        throw new AppError(409, "Insufficient eligible stock in this batch");
      }

      const [transfer] = await InventoryTransfer.create([{
        sourceOrganization: request.user._id,
        destinationOrganization: destination._id,
        inventoryItem: sourceItem._id,
        batchId: sourceItem.batchId,
        bloodGroup: sourceItem.bloodGroup,
        component: sourceItem.component,
        collectionDate: sourceItem.collectionDate,
        expiryDate: sourceItem.expiryDate,
        quantity,
        status: "pending",
        statusHistory: [{ status: "pending", actor: request.user._id, note }],
        idempotencyKey,
      }], { session });

      await InventoryTransaction.create([{
        organization: request.user._id,
        inventoryItem: sourceItem._id,
        transfer: transfer._id,
        actor: request.user._id,
        type: "reserved",
        quantity,
        reference: transfer._id.toString(),
      }], { session });
      notificationsToEmail = await createUserNotifications({
        recipientIds: [destination._id],
        actorId: request.user._id,
        type: "transfer_offer",
        title: "Inventory transfer offer",
        message: "Your organization has received an inventory transfer offer.",
        resourceType: "inventory_transfer",
        resourceId: transfer._id,
        eventKey: `transfer:${transfer._id}:offered`,
        session,
      });
      created = transfer;
    });
  } catch (error) {
    if (error.code !== 11000) {
      throw error;
    }
    created = await findIdempotentTransfer(request, idempotencyKey, input);
    if (!created) {
      throw error;
    }
    wasExisting = true;
  } finally {
    await session.endSession();
  }

  const notificationWarning = wasExisting
    ? null
    : await notifyEmailAfterAction(notificationsToEmail);
  const populated = await populatedTransferQuery(InventoryTransfer.findById(created._id));
  return response.status(wasExisting ? 200 : 201).json({
    transfer: serializeTransfer(populated),
    ...(notificationWarning ? { notificationWarning } : {}),
  });
}

async function getOwnedTransfer(transferId, organizationId, direction, session) {
  const ownershipFilter = direction === "incoming"
    ? { destinationOrganization: organizationId }
    : { sourceOrganization: organizationId };
  const transfer = await InventoryTransfer.findOne({ _id: transferId, ...ownershipFilter }).session(session);
  if (transfer) {
    return transfer;
  }
  throw new AppError(404, "Transfer not found");
}

async function changeTransferStatus(request, response, action) {
  const transferId = request.params.id.toLowerCase();
  const isDecision = action === "accept" || action === "reject";
  const direction = isDecision ? "incoming" : "outgoing";
  const note = request.body.note?.trim();
  const terminalStatus = action === "accept"
    ? "completed"
    : action === "reject"
      ? "rejected"
      : action === "return"
        ? "returned"
        : "cancelled";
  const session = await mongoose.startSession();
  let result;
  let notificationsToEmail = [];

  try {
    await session.withTransaction(async () => {
      const transfer = await getOwnedTransfer(transferId, request.user._id, direction, session);
      if (transfer.status === terminalStatus) {
        result = transfer;
        return;
      }
      const expectedStatus = action === "return" ? "rejected" : "pending";
      if (transfer.status !== expectedStatus) {
        throw new AppError(409, action === "return"
          ? "Only rejected transfers can be marked physically returned"
          : "Only pending transfers can be changed");
      }

      const isAccepting = action === "accept";
      const shouldRelease = action === "cancel" || action === "return";
      let destinationBatchId;
      let sourceItem;
      if (isAccepting || shouldRelease) {
        const sourceItemFilter = {
          _id: transfer.inventoryItem,
          organization: transfer.sourceOrganization,
          reservedUnits: { $gte: transfer.quantity },
        };
        if (isAccepting) {
          sourceItemFilter.expiryDate = { $gt: new Date() };
        }
        sourceItem = await BloodInventory.findOneAndUpdate(
          sourceItemFilter,
          {
            $inc: isAccepting
              ? { reservedUnits: -transfer.quantity, transferredUnits: transfer.quantity }
              : { reservedUnits: -transfer.quantity, availableUnits: transfer.quantity },
          },
          { new: true, session },
        );
        if (!sourceItem) {
          throw new AppError(409, isAccepting
            ? "The reserved batch has expired or is no longer available for transfer"
            : "The source reservation could not be released");
        }
      }

      if (isAccepting) {
        destinationBatchId = `TR-${new mongoose.Types.ObjectId().toString()}`;
        const [destinationItem] = await BloodInventory.create([{
          organization: transfer.destinationOrganization,
          batchId: destinationBatchId,
          bloodGroup: transfer.bloodGroup,
          component: transfer.component,
          collectionDate: transfer.collectionDate,
          expiryDate: transfer.expiryDate,
          totalUnits: transfer.quantity,
          availableUnits: transfer.quantity,
          reservedUnits: 0,
          issuedUnits: 0,
          transferredUnits: 0,
          disposedUnits: 0,
        }], { session });

        await InventoryTransaction.create([
          {
            organization: transfer.sourceOrganization,
            inventoryItem: sourceItem._id,
            transfer: transfer._id,
            actor: request.user._id,
            type: "transferred_out",
            quantity: transfer.quantity,
            reference: transfer.batchId,
          },
          {
            organization: transfer.destinationOrganization,
            inventoryItem: destinationItem._id,
            transfer: transfer._id,
            actor: request.user._id,
            type: "received",
            quantity: transfer.quantity,
            reference: transfer.batchId,
          },
        ], { session });
      } else if (shouldRelease) {
        await InventoryTransaction.create([{
          organization: transfer.sourceOrganization,
          inventoryItem: sourceItem._id,
          transfer: transfer._id,
          actor: request.user._id,
          type: "released",
          quantity: transfer.quantity,
          reference: transfer._id.toString(),
        }], { session });
      }

      const updated = await InventoryTransfer.findOneAndUpdate(
        { _id: transfer._id, status: expectedStatus },
        {
          $set: {
            status: terminalStatus,
            ...(destinationBatchId ? { destinationBatchId } : {}),
          },
          $push: {
            statusHistory: {
              status: terminalStatus,
              actor: request.user._id,
              note,
            },
          },
        },
        { new: true, session },
      );
      if (!updated) {
        throw new AppError(409, "Transfer was changed by another action");
      }
      const counterpartyId = transfer.sourceOrganization.toString() === request.user._id.toString()
        ? transfer.destinationOrganization
        : transfer.sourceOrganization;
      const statusMessage = {
        completed: "Receipt of an inventory transfer has been confirmed.",
        rejected: "An inventory transfer offer has been rejected.",
        returned: "A rejected inventory transfer has been marked physically returned.",
        cancelled: "An inventory transfer offer has been cancelled.",
      }[terminalStatus];
      notificationsToEmail = await createUserNotifications({
        recipientIds: [counterpartyId],
        actorId: request.user._id,
        type: "transfer_update",
        title: "Inventory transfer updated",
        message: statusMessage,
        resourceType: "inventory_transfer",
        resourceId: transfer._id,
        eventKey: `transfer:${transfer._id}:status:${terminalStatus}`,
        session,
      });
      result = updated;
    });
  } finally {
    await session.endSession();
  }

  const notificationWarning = await notifyEmailAfterAction(notificationsToEmail);
  const populated = await populatedTransferQuery(InventoryTransfer.findById(result._id));
  return response.json({
    transfer: serializeTransfer(populated),
    ...(notificationWarning ? { notificationWarning } : {}),
  });
}

async function decideTransfer(request, response) {
  const { decision } = request.body;
  return changeTransferStatus(request, response, decision === "accept" ? "accept" : "reject");
}

async function cancelTransfer(request, response) {
  return changeTransferStatus(request, response, "cancel");
}

async function confirmTransferReturn(request, response) {
  return changeTransferStatus(request, response, "return");
}

module.exports = {
  cancelTransfer,
  createTransfer,
  decideTransfer,
  confirmTransferReturn,
  listOrganizations,
  listTransfers,
  serializeTransfer,
};
