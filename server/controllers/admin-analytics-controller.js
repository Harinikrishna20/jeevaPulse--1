const { getAdminAnalytics } = require("../services/admin-analytics-service");

async function getAnalytics(request, response) {
  const analytics = await getAdminAnalytics(request.query);
  return response
    .set("Cache-Control", "no-store")
    .json(analytics);
}

module.exports = { getAnalytics };
