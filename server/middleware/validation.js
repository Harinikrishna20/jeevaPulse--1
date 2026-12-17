const { validationResult } = require("express-validator");

function validateRequest(request, response, next) {
  const errors = validationResult(request);
  if (!errors.isEmpty()) {
    return response.status(400).json({
      error: "Validation failed",
      details: errors.array().map(({ path, msg }) => ({ field: path, message: msg })),
    });
  }

  return next();
}

module.exports = { validateRequest };
