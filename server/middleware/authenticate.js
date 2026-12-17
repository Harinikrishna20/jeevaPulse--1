const { User } = require("../models/User");
const AppError = require("../utils/app-error");
const { verifyAccessToken } = require("../services/token-service");

async function authenticate(request, response, next) {
  const authorization = request.get("authorization");
  if (!authorization || !authorization.startsWith("Bearer ")) {
    return response.status(401).json({ error: "Authentication required" });
  }

  let payload;
  try {
    payload = verifyAccessToken(authorization.slice(7));
  } catch (error) {
    if (error instanceof AppError) {
      return response.status(error.statusCode).json({ error: error.message });
    }

    return response.status(401).json({ error: "Invalid or expired access token" });
  }

  const user = await User.findById(payload.sub).select("+tokenVersion");
  if (!user || !user.isActive || user.tokenVersion !== payload.ver) {
    return response.status(401).json({ error: "Invalid or expired access token" });
  }

  request.user = user;
  return next();
}

module.exports = { authenticate };
