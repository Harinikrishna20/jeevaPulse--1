require("dotenv").config();

const cors = require("cors");
const express = require("express");
const rateLimit = require("express-rate-limit");
const helmet = require("helmet");
const mongoose = require("mongoose");
const { connectDatabase } = require("./config/database");
const { parsePort, validateRuntimeConfig } = require("./config/runtime-config");
const donationsRoute = require("./routes/donations");
const { errorHandler } = require("./middleware/error-handler");
const requireDatabase = require("./middleware/require-database");
const adminRoute = require("./routes/admin");
const authRoute = require("./routes/auth");
const bloodRequestRoute = require("./routes/blood-requests");
const donorRoute = require("./routes/donors");
const healthRoute = require("./routes/health");
const hospitalsRoute = require("./routes/hospitals");
const hospitalStaffRoute = require("./routes/hospital-staff");
const inventoryRoute = require("./routes/inventory");
const notificationsRoute = require("./routes/notifications");
const profileRoute = require("./routes/profile");
const publicRoute = require("./routes/public");
const transfersRoute = require("./routes/transfers");
const volunteersRoute = require("./routes/volunteers");

const app = express();
const allowedClientOrigins = [process.env.CLIENT_ORIGIN || "http://localhost:5173"];

if (process.env.NODE_ENV !== "production") {
  allowedClientOrigins.push(/^http:\/\/(localhost|127\.0\.0\.1):517[3-9]$/);
}

app.disable("x-powered-by");
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      "script-src": ["'self'", "https://accounts.google.com/gsi/client"],
      "frame-src": ["'self'", "https://accounts.google.com/gsi/"],
      "connect-src": ["'self'", "https://accounts.google.com/gsi/"],
    },
  },
}));
app.use(cors({
  origin: allowedClientOrigins,
}));
app.use(express.json({ limit: "10kb" }));
app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: "draft-8",
  legacyHeaders: false,
}));

app.use("/api/health", healthRoute);
app.use("/api/public", requireDatabase, publicRoute);
app.use("/api/hospitals", requireDatabase, hospitalsRoute);
app.use("/api/hospital-staff", requireDatabase, hospitalStaffRoute);
app.use("/api/auth", requireDatabase, authRoute);
app.use("/api/profile", requireDatabase, profileRoute);
app.use("/api/admin", requireDatabase, adminRoute);
app.use("/api/donors", requireDatabase, donorRoute);
app.use("/api/volunteers", requireDatabase, volunteersRoute);
app.use("/api/donations", requireDatabase, donationsRoute);
app.use("/api/blood-requests", requireDatabase, bloodRequestRoute);
app.use("/api/inventory", requireDatabase, inventoryRoute);
app.use("/api/transfers", requireDatabase, transfersRoute);
app.use("/api/notifications", requireDatabase, notificationsRoute);

app.use((_request, response) => {
  response.status(404).json({ error: "Route not found" });
});
app.use(errorHandler);

async function startServer() {
  validateRuntimeConfig(process.env);
  const port = parsePort(process.env.PORT);

  if (!process.env.JWT_SECRET || Buffer.byteLength(process.env.JWT_SECRET, "utf8") < 32) {
    console.warn("JWT_SECRET is not configured. Authentication endpoints will return 503.");
  }

  if (process.env.MONGODB_URI) {
    await connectDatabase(process.env.MONGODB_URI);
  } else {
    console.warn("MONGODB_URI is not set. API will start without a database connection.");
  }

  const server = app.listen(port, () => {
    console.log(`JeevaPulse API listening on http://localhost:${port}`);
  });

  const shutdown = (signal) => {
    console.log(`${signal} received. Closing server.`);
    server.close(async (error) => {
      if (error) {
        console.error("Failed to close the HTTP server cleanly:", error);
        process.exitCode = 1;
      }

      if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
      }

      process.exit();
    });
  };

  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
}

startServer().catch((error) => {
  console.error("JeevaPulse API failed to start:", error.message);
  process.exitCode = 1;
});
