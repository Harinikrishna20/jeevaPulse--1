const { BloodRequest } = require("../models/BloodRequest");
const {
  buildDemandForecast,
  getDemandForecastWindow,
} = require("../services/demand-forecast-service");

async function getDemandForecast(_request, response) {
  const now = new Date();
  const { historyStart, recentStart } = getDemandForecastWindow(now);
  const aggregates = await BloodRequest.aggregate([
    { $match: { createdAt: { $gte: historyStart } } },
    {
      $group: {
        _id: { bloodGroup: "$bloodGroup", component: "$component" },
        requestCount: { $sum: 1 },
        historicalUnits: { $sum: "$quantity" },
        recentSevenDayUnits: {
          $sum: {
            $cond: [{ $gte: ["$createdAt", recentStart] }, "$quantity", 0],
          },
        },
        previousTwentyOneDayUnits: {
          $sum: {
            $cond: [{ $lt: ["$createdAt", recentStart] }, "$quantity", 0],
          },
        },
      },
    },
    {
      $project: {
        _id: 0,
        bloodGroup: "$_id.bloodGroup",
        component: "$_id.component",
        requestCount: 1,
        historicalUnits: 1,
        recentSevenDayUnits: 1,
        previousTwentyOneDayUnits: 1,
      },
    },
  ]);

  return response.json(buildDemandForecast(aggregates, now));
}

module.exports = { getDemandForecast };
