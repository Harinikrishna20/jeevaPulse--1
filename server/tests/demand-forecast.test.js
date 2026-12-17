const assert = require("node:assert/strict");
const test = require("node:test");
const {
  buildDemandForecast,
  getDemandForecastWindow,
} = require("../services/demand-forecast-service");

const generatedAt = new Date("2026-12-18T00:00:00.000Z");

function aggregate(overrides = {}) {
  return {
    bloodGroup: "O+",
    component: "whole_blood",
    requestCount: 4,
    historicalUnits: 20,
    recentSevenDayUnits: 8,
    previousTwentyOneDayUnits: 12,
    ...overrides,
  };
}

test("demand forecast projects a 28-day average and reports a rising trend", () => {
  const result = buildDemandForecast([
    aggregate({ recentSevenDayUnits: 9, previousTwentyOneDayUnits: 9 }),
  ], generatedAt);

  assert.equal(result.generatedAt, generatedAt.toISOString());
  assert.equal(result.historyDays, 28);
  assert.equal(result.forecastDays, 7);
  assert.equal(result.items[0].forecastUnitsNextSevenDays, 5);
  assert.equal(result.items[0].trend, "rising");
  assert.equal(result.items[0].trendChangePercent, 200);
});

test("low-sample aggregates are omitted and no-history baseline stays stable", () => {
  const result = buildDemandForecast([
    aggregate({ requestCount: 2 }),
    aggregate({ recentSevenDayUnits: 0, previousTwentyOneDayUnits: 0 }),
  ], generatedAt);

  assert.equal(result.minimumRequestCount, 3);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].trend, "stable");
  assert.equal(result.items[0].trendChangePercent, null);
});

test("trend is falling only beyond the configured relative threshold", () => {
  const result = buildDemandForecast([
    aggregate({ recentSevenDayUnits: 2, previousTwentyOneDayUnits: 12 }),
    aggregate({ bloodGroup: "A+", recentSevenDayUnits: 6, previousTwentyOneDayUnits: 15 }),
  ], generatedAt);

  assert.equal(result.items.find((item) => item.bloodGroup === "O+").trend, "falling");
  assert.equal(result.items.find((item) => item.bloodGroup === "A+").trend, "stable");
  assert.equal(result.items.find((item) => item.bloodGroup === "A+").trendChangePercent, 20);
});

test("forecast windows include the latest seven days inside the 28-day history", () => {
  const { historyStart, recentStart } = getDemandForecastWindow(generatedAt);

  assert.equal(historyStart.toISOString(), "2026-11-20T00:00:00.000Z");
  assert.equal(recentStart.toISOString(), "2026-12-11T00:00:00.000Z");
});
