require("dotenv").config();

const bcrypt = require("bcryptjs");
const { connectDatabase } = require("../config/database");
const { User } = require("../models/User");

async function createAdmin() {
  const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD, MONGODB_URI } = process.env;
  if (!MONGODB_URI) {
    throw new Error("Set MONGODB_URI before creating an administrator.");
  }
  if (!ADMIN_NAME || !ADMIN_EMAIL || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ADMIN_EMAIL)) {
    throw new Error("Set ADMIN_NAME and a valid ADMIN_EMAIL.");
  }
  if (!ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12 || Buffer.byteLength(ADMIN_PASSWORD, "utf8") > 72) {
    throw new Error("Set an ADMIN_PASSWORD between 12 characters and 72 bytes.");
  }

  await connectDatabase(MONGODB_URI);
  const email = ADMIN_EMAIL.trim().toLowerCase();
  if (await User.exists({ email })) {
    throw new Error("An account already exists for ADMIN_EMAIL. No changes were made.");
  }

  const user = await User.create({
    fullName: ADMIN_NAME.trim(),
    email,
    passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 12),
    role: "admin",
    verificationStatus: "verified",
  });
  console.log(`Administrator account created for ${user.email}.`);
}

createAdmin()
  .catch((error) => {
    console.error("Administrator setup failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    const mongoose = require("mongoose");
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });
