const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;
const HISTORY_DAYS = 28;
const FORECAST_DAYS = 7;
const MINIMUM_REQUESTS = 3;
const TREND_THRESHOLD_PERCENT = 20;

function roundToOneDecimal(value) {
  return Math.round(value * 10) / 10;
}

function buildDemandForecast(aggregates, now = new Date()) {
  const items = aggregates
    .filter((item) => item.requestCount >= MINIMUM_REQUESTS)
    .map((item) => {
      const previousWeeklyAverage = item.previousTwentyOneDayUnits / 3;
      const rawTrendChangePercent = previousWeeklyAverage === 0
        ? null
        : ((item.recentSevenDayUnits / previousWeeklyAverage) - 1) * 100;
      const trendChangePercent = previousWeeklyAverage === 0
        ? null
        : Math.round(rawTrendChangePercent);
      let trend = "stable";

      if (previousWeeklyAverage === 0 && item.recentSevenDayUnits > 0) {
        trend = "rising";
      } else if (rawTrendChangePercent > TREND_THRESHOLD_PERCENT) {
        trend = "rising";
      } else if (rawTrendChangePercent < -TREND_THRESHOLD_PERCENT) {
        trend = "falling";
      }

      return {
        bloodGroup: item.bloodGroup,
        component: item.component,
        historicalRequestCount: item.requestCount,
        historicalUnits: item.historicalUnits,
        recentSevenDayUnits: item.recentSevenDayUnits,
        previousTwentyOneDayUnits: item.previousTwentyOneDayUnits,
        forecastUnitsNextSevenDays: roundToOneDecimal(item.historicalUnits / 4),
        trend,
        trendChangePercent,
      };
    })
    .sort((left, right) => (
      right.forecastUnitsNextSevenDays - left.forecastUnitsNextSevenDays
      || left.bloodGroup.localeCompare(right.bloodGroup)
      || left.component.localeCompare(right.component)
    ));

  return {
    generatedAt: now.toISOString(),
    historyDays: HISTORY_DAYS,
    forecastDays: FORECAST_DAYS,
    minimumRequestCount: MINIMUM_REQUESTS,
    items,
  };
}

function getDemandForecastWindow(now = new Date()) {
  const recentStart = new Date(now.getTime() - FORECAST_DAYS * DAY_IN_MILLISECONDS);
  const historyStart = new Date(now.getTime() - HISTORY_DAYS * DAY_IN_MILLISECONDS);
  return { historyStart, recentStart };
}

module.exports = {
  buildDemandForecast,
  getDemandForecastWindow,
  HISTORY_DAYS,
  FORECAST_DAYS,
  MINIMUM_REQUESTS,
};
