const mongoose = require("mongoose");

function requireDatabase(_request, response, next) {
  if (mongoose.connection.readyState !== 1) {
    return response.status(503).json({ error: "Database is unavailable. Try again after MongoDB connects." });
  }
  return next();
}

module.exports = requireDatabase;
