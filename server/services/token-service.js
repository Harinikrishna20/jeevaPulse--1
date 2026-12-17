const jwt = require("jsonwebtoken");
const AppError = require("../utils/app-error");

const issuer = "jeevapulse-api";
const audience = "jeevapulse-client";

function getSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
    throw new AppError(503, "Authentication is not configured. Set JWT_SECRET to at least 32 characters.");
  }
  return secret;
}

function createAccessToken(user) {
  return jwt.sign({
    sub: user._id.toString(),
    ver: user.tokenVersion || 0,
  }, getSecret(), {
    algorithm: "HS256",
    expiresIn: "12h",
    issuer,
    audience,
  });
}

function verifyAccessToken(token) {
  return jwt.verify(token, getSecret(), {
    algorithms: ["HS256"],
    issuer,
    audience,
  });
}

module.exports = { createAccessToken, verifyAccessToken };
