const express = require("express");
const mongoose = require("mongoose");

const router = express.Router();

router.get("/live", (_request, response) => {
  response.json({ status: "live", service: "JeevaPulse API" });
});

router.get("/ready", (_request, response) => {
  const connected = mongoose.connection.readyState === 1;
  response.status(connected ? 200 : 503).json({
    status: connected ? "ready" : "not_ready",
    service: "JeevaPulse API",
    database: connected ? "connected" : "disconnected",
  });
});

router.get("/", (_request, response) => {
  const connected = mongoose.connection.readyState === 1;

  response.json({
    status: "ok",
    service: "JeevaPulse API",
    database: {
      status: connected ? "connected" : "disconnected",
      name: connected ? mongoose.connection.name : null,
    },
    timestamp: new Date().toISOString(),
  });
});

module.exports = router;
