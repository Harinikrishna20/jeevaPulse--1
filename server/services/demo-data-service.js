const crypto = require("node:crypto");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { AdminAuditEvent } = require("../models/AdminAuditEvent");
const { BloodRequest } = require("../models/BloodRequest");
const { BloodInventory } = require("../models/BloodInventory");
const { DonorProfile } = require("../models/DonorProfile");
const { DonorResponse } = require("../models/DonorResponse");
const { DonationRecord } = require("../models/DonationRecord");
const { InventoryTransaction } = require("../models/InventoryTransaction");
const { InventoryTransfer } = require("../models/InventoryTransfer");
const { Notification } = require("../models/Notification");
const { User } = require("../models/User");
const { VolunteerResponse } = require("../models/VolunteerResponse");
const AppError = require("../utils/app-error");

const firstNames = [
  "Ananya", "Rahul", "Priya", "Arjun", "Sneha", "Karthik", "Pooja", "Aditya",
  "Divya", "Rohan", "Nandini", "Akash", "Meghana", "Varun", "Kavya", "Harshitha",
  "Abhishek", "Aishwarya", "Sanjay", "Neha", "Deepak", "Shreya", "Manjunath", "Swathi",
  "Naveen", "Ishita", "Vikram", "Lakshmi", "Siddharth", "Meera", "Pranav", "Aditi",
  "Suresh", "Anjali", "Ravi", "Sowmya", "Girish", "Tanya", "Mohan", "Bhavana",
];
const surnames = [
  "Sharma", "Kumar", "Reddy", "Nair", "Gowda", "Shetty", "Verma", "Rao", "Menon",
  "Kulkarni", "Hegde", "Patil", "Joshi", "Das", "Iyer", "Desai", "Pillai", "Naidu",
  "Bhat", "Mishra", "Chandra", "Kapoor", "Murthy", "Saxena", "Banerjee",
];
const localities = [
  "Jayanagar", "BTM Layout", "JP Nagar", "Banashankari", "Vijayanagar", "Rajajinagar",
  "Malleshwaram", "Whitefield", "Marathahalli", "Electronic City", "Yelahanka", "Hebbal",
  "Indiranagar", "Koramangala",
];
const organizationNames = [
  ["GreenLife Multispeciality Hospital", "hospital"],
  ["CityCare Medical Centre", "hospital"],
  ["Sunrise Blood Centre", "blood_bank"],
  ["Lifeline Blood Bank", "blood_bank"],
  ["Unity Healthcare Hospital", "hospital"],
  ["Arogya Multispeciality Centre", "hospital"],
  ["Hopewell Medical Centre", "hospital"],
  ["CareFirst Blood Bank", "blood_bank"],
  ["Jeevan Jyothi Hospital", "hospital"],
  ["HealthBridge Medical Centre", "hospital"],
  ["NewLife Blood Centre", "blood_bank"],
  ["Shree Sai Multispeciality Hospital", "hospital"],
  ["Sanjeevani Community Hospital", "hospital"],
  ["Namma City Blood Bank", "blood_bank"],
  ["Sampoorna Medical Centre", "hospital"],
  ["Pranava Blood Centre", "blood_bank"],
  ["Sudarshan Healthcare Hospital", "hospital"],
  ["Amara Blood Bank", "blood_bank"],
  ["Vistara Multispeciality Centre", "hospital"],
  ["Karuna Community Blood Centre", "blood_bank"],
];
const bloodGroups = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const components = ["whole_blood", "packed_red_blood_cells", "platelets", "plasma"];
const demoModels = [
  ["users", User],
  ["donorProfiles", DonorProfile],
  ["bloodRequests", BloodRequest],
  ["donorResponses", DonorResponse],
  ["volunteerResponses", VolunteerResponse],
  ["donationRecords", DonationRecord],
  ["bloodInventory", BloodInventory],
  ["inventoryTransactions", InventoryTransaction],
  ["inventoryTransfers", InventoryTransfer],
  ["notifications", Notification],
  ["adminAuditEvents", AdminAuditEvent],
];

function demoId(key) {
  return new mongoose.Types.ObjectId(
    crypto.createHash("sha256").update(`jeevapulse-demo-v1:${key}`).digest("hex").slice(0, 24),
  );
}

function dateWithinSevenDays(now, index, minuteOffset = 0) {
  const offsetMs = (index * 173 * 60000 + minuteOffset * 60000) % (7 * 86400000);
  return new Date(now.getTime() - offsetMs);
}

function getDemoCounts(records) {
  return Object.fromEntries(demoModels.map(([name]) => [name, records[name].length]));
}

function buildDemoRecords({ now = new Date(), passwordHash }) {
  if (!passwordHash) {
    throw new Error("A hashed demo account password is required.");
  }
  const donors = Array.from({ length: 100 }, (_value, index) => {
    const fullName = `${firstNames[index % firstNames.length]} ${surnames[Math.floor(index / firstNames.length)]}`;
    const emailName = fullName.toLowerCase().replace(/[^a-z0-9]+/g, ".");
    return {
      _id: demoId(`donor-${index}`),
      fullName,
      email: `${emailName}.${String(index + 1).padStart(3, "0")}@example.com`,
      passwordHash,
      role: "donor",
      phone: `+91-00000-${String(index).padStart(5, "0")}`,
      city: localities[index % localities.length],
      bloodGroup: bloodGroups[index % bloodGroups.length],
      isActive: index % 20 !== 19,
      isDemo: true,
      createdAt: dateWithinSevenDays(now, index),
      updatedAt: dateWithinSevenDays(now, index, 190),
    };
  });
  const organizations = organizationNames.map(([organizationName, role], index) => ({
    _id: demoId(`organization-${index}`),
    fullName: organizationName,
    email: `demo.organization.${String(index + 1).padStart(2, "0")}@example.com`,
    passwordHash,
    role,
    phone: `+91-00001-${String(index).padStart(5, "0")}`,
    city: localities[(index * 3) % localities.length],
    organizationName,
    verificationStatus: "verified",
    isActive: true,
    isDemo: true,
    createdAt: dateWithinSevenDays(now, index + 3, 35),
    updatedAt: dateWithinSevenDays(now, index + 3, 210),
  }));
  const volunteers = Array.from({ length: 25 }, (_value, index) => {
    const fullName = `${firstNames[(index + 11) % firstNames.length]} ${surnames[(index * 3 + 5) % surnames.length]}`;
    return {
      _id: demoId(`volunteer-${index}`),
      fullName,
      email: `demo.volunteer.${String(index + 1).padStart(3, "0")}@example.com`,
      passwordHash,
      role: "volunteer",
      phone: `+91-00002-${String(index).padStart(5, "0")}`,
      city: localities[(index * 5) % localities.length],
      isActive: true,
      isDemo: true,
      createdAt: dateWithinSevenDays(now, index + 20, 45),
      updatedAt: dateWithinSevenDays(now, index + 20, 250),
    };
  });

  const donorProfiles = donors.map((donor, index) => ({
    _id: demoId(`donor-profile-${index}`),
    user: donor._id,
    availability: index % 4 === 0 ? "unavailable" : "available",
    shareContactOnResponse: false,
    ...(index % 5 === 0 ? { lastDonationAt: dateWithinSevenDays(now, index + 35) } : {}),
    isDemo: true,
    createdAt: donor.createdAt,
    updatedAt: donor.updatedAt,
  }));

  const requests = Array.from({ length: 42 }, (_value, index) => {
    const organization = organizations[index % 12];
    const createdAt = dateWithinSevenDays(now, index + 17, 150);
    const priority = index % 4 === 0 ? "emergency" : index % 3 === 0 ? "urgent" : "standard";
    const status = index % 6 === 0 ? "fulfilled"
      : index % 8 === 0 ? "cancelled"
        : index % 5 === 0 ? "in_progress" : "open";
    const id = demoId(`request-${index}`);
    return {
      _id: id,
      requester: organization._id,
      createdByRole: "hospital",
      bloodGroup: bloodGroups[(index * 3) % bloodGroups.length],
      component: components[index % components.length],
      quantity: (index % 4) + 1,
      priority,
      city: localities[(index * 2) % localities.length],
      hospitalName: organization.organizationName,
      patientReference: `DEMO-CASE-${String(index + 1).padStart(3, "0")}`,
      requiredBy: new Date(now.getTime() + ((index % 48) + 4) * 3600000),
      notes: "Fictional demonstration request. Not a real patient or emergency.",
      status,
      statusHistory: [{ status: "open", actor: organization._id, changedAt: createdAt }],
      priorityHistory: priority === "standard" ? [] : [{
        fromPriority: "standard",
        toPriority: priority,
        actor: organization._id,
        reason: "Fictional demonstration priority for interface testing only.",
        changedAt: createdAt,
      }],
      isDemo: true,
      createdAt,
      updatedAt: dateWithinSevenDays(now, index + 31, 370),
    };
  });

  const donorResponses = Array.from({ length: 60 }, (_value, index) => {
    const createdAt = dateWithinSevenDays(now, index + 42, 500);
    return {
      _id: demoId(`donor-response-${index}`),
      request: requests[(index * 7) % requests.length]._id,
      donor: donors[index]._id,
      status: index % 7 === 0 ? "withdrawn" : "interested",
      isDemo: true,
      createdAt,
      updatedAt: dateWithinSevenDays(now, index + 50, 720),
    };
  });

  const volunteerResponses = Array.from({ length: 30 }, (_value, index) => ({
    _id: demoId(`volunteer-response-${index}`),
    request: requests[(index * 5 + 2) % requests.length]._id,
    volunteer: volunteers[index % volunteers.length]._id,
    status: index % 6 === 0 ? "withdrawn" : "interested",
    sharePhone: false,
    isDemo: true,
    createdAt: dateWithinSevenDays(now, index + 57, 900),
    updatedAt: dateWithinSevenDays(now, index + 60, 1100),
  }));

  const donations = Array.from({ length: 18 }, (_value, index) => {
    const donationDate = dateWithinSevenDays(now, index + 64, 680);
    return {
      _id: demoId(`donation-${index}`),
      donor: donors[index]._id,
      organization: organizations[(index * 2) % organizations.length]._id,
      donationDate,
      referenceCode: `DEMO-DON-${String(index + 1).padStart(3, "0")}`,
      status: "verified",
      reviewedAt: dateWithinSevenDays(now, index + 70, 800),
      reviewedBy: organizations[(index * 2) % organizations.length]._id,
      isDemo: true,
      createdAt: dateWithinSevenDays(now, index + 75, 970),
      updatedAt: dateWithinSevenDays(now, index + 80, 1110),
    };
  });

  const bloodBanks = organizations.filter((organization) => organization.role === "blood_bank");
  const inventory = Array.from({ length: 24 }, (_value, index) => {
    const batchIndex = index + 1;
    const collectionDate = dateWithinSevenDays(now, index + 85, 360);
    return {
      _id: demoId(`inventory-${index}`),
      organization: bloodBanks[index % bloodBanks.length]._id,
      batchId: `DEMO-BATCH-${String(batchIndex).padStart(3, "0")}`,
      bloodGroup: bloodGroups[index % bloodGroups.length],
      component: components[index % components.length],
      collectionDate,
      expiryDate: new Date(now.getTime() + ((index % 60) + 3) * 86400000),
      totalUnits: (index % 8) + 1,
      availableUnits: (index % 8) + 1,
      reservedUnits: 0,
      issuedUnits: 0,
      transferredUnits: 0,
      disposedUnits: 0,
      isDemo: true,
      createdAt: dateWithinSevenDays(now, index + 87, 510),
      updatedAt: dateWithinSevenDays(now, index + 92, 940),
    };
  });
  const inventoryTransactions = inventory.map((item, index) => ({
    _id: demoId(`inventory-transaction-${index}`),
    organization: item.organization,
    inventoryItem: item._id,
    actor: item.organization,
    type: "received",
    quantity: item.totalUnits,
    reference: item.batchId,
    isDemo: true,
    createdAt: item.createdAt,
    updatedAt: item.createdAt,
  }));

  const recipients = [...donors, ...organizations, ...volunteers];
  const notifications = Array.from({ length: 120 }, (_value, index) => {
    const recipient = recipients[index % recipients.length];
    const request = requests[index % requests.length];
    return {
      _id: demoId(`notification-${index}`),
      recipient: recipient._id,
      type: index % 3 === 0 ? "request_status" : index % 3 === 1 ? "donor_response" : "inventory_alert",
      title: "Demonstration activity",
      message: "Fictional JeevaPulse demo activity. No real-world action or service was triggered.",
      resourceType: index % 3 === 2 ? "inventory" : "blood_request",
      resourceId: index % 3 === 2 ? inventory[index % inventory.length]._id : request._id,
      dedupeKey: `demo-notification-${index}:${recipient._id}`,
      readAt: index % 2 === 0 ? dateWithinSevenDays(now, index + 99) : null,
      isDemo: true,
      createdAt: dateWithinSevenDays(now, index + 104, 1200),
      updatedAt: dateWithinSevenDays(now, index + 106, 1300),
    };
  });

  return {
    users: [...donors, ...organizations, ...volunteers],
    donorProfiles,
    bloodRequests: requests,
    donorResponses,
    volunteerResponses,
    donationRecords: donations,
    bloodInventory: inventory,
    inventoryTransactions,
    inventoryTransfers: [],
    notifications,
    adminAuditEvents: [],
  };
}

async function assertNoGenuineRecordCollisions(records) {
  const userRecords = records.users;
  const ids = userRecords.map((record) => record._id);
  const emails = userRecords.map((record) => record.email);
  const [idCollision, emailCollision] = await Promise.all([
    User.findOne({ _id: { $in: ids }, isDemo: { $ne: true } }).select("_id").lean(),
    User.findOne({ email: { $in: emails }, isDemo: { $ne: true } }).select("_id").lean(),
  ]);
  if (idCollision || emailCollision) {
    throw new Error("A generated demo identity collides with an existing non-demo account. No demo records were seeded.");
  }

  for (const [name, Model] of demoModels.slice(1)) {
    const recordIds = records[name].map((record) => record._id);
    if (recordIds.length === 0) {
      continue;
    }
    const collision = await Model.findOne({
      _id: { $in: recordIds },
      isDemo: { $ne: true },
    }).select("_id").lean();
    if (collision) {
      throw new Error(`A generated demo ${name} record collides with an existing non-demo record. No demo records were seeded.`);
    }
  }
}

async function seedDemoRecords(records) {
  await assertNoGenuineRecordCollisions(records);
  const counts = {};
  for (const [name, Model] of demoModels) {
    const documents = records[name];
    if (documents.length === 0) {
      counts[name] = 0;
      continue;
    }
    const result = await Model.bulkWrite(documents.map((document) => ({
      updateOne: {
        filter: { _id: document._id, isDemo: true },
        update: { $setOnInsert: document },
        upsert: true,
      },
    })), { ordered: true, timestamps: false });
    counts[name] = result.upsertedCount || 0;
  }
  return counts;
}

async function generateDemoRecords(password) {
  if (!password || password.length < 12 || Buffer.byteLength(password, "utf8") > 72) {
    throw new AppError(400, "DEMO_ACCOUNT_PASSWORD must be between 12 characters and 72 bytes.");
  }
  const records = buildDemoRecords({
    now: new Date(),
    passwordHash: await bcrypt.hash(password, 12),
  });
  return {
    records: getDemoCounts(records),
    inserted: await seedDemoRecords(records),
  };
}

async function countDemoRecords() {
  const counts = {};
  const [collectionCounts, donorCount, hospitalCount, bloodBankCount, volunteerCount] = await Promise.all([
    Promise.all(demoModels.map(async ([name, Model]) => [name, await Model.countDocuments({ isDemo: true })])),
    User.countDocuments({ isDemo: true, role: "donor" }),
    User.countDocuments({ isDemo: true, role: "hospital" }),
    User.countDocuments({ isDemo: true, role: "blood_bank" }),
    User.countDocuments({ isDemo: true, role: "volunteer" }),
  ]);
  Object.assign(counts, Object.fromEntries(collectionCounts));
  counts.demoDonors = donorCount;
  counts.demoHospitals = hospitalCount;
  counts.demoBloodBanks = bloodBankCount;
  counts.demoVolunteers = volunteerCount;
  return counts;
}

async function resetDemoRecords() {
  const counts = {};
  for (const [name, Model] of demoModels) {
    const result = await Model.deleteMany({ isDemo: true });
    counts[name] = result.deletedCount || 0;
  }
  return counts;
}

function assertDemoManagementEnabled() {
  if (process.env.NODE_ENV === "production"
    || process.env.DEMO_DATA_ENABLED !== "true"
    || !process.env.DEMO_DATABASE_NAME
    || mongoose.connection.name !== process.env.DEMO_DATABASE_NAME) {
    throw new AppError(503, "Demo data management is not enabled for this database.");
  }
}

module.exports = {
  assertDemoManagementEnabled,
  buildDemoRecords,
  countDemoRecords,
  demoModels,
  generateDemoRecords,
  getDemoCounts,
  resetDemoRecords,
  seedDemoRecords,
};
