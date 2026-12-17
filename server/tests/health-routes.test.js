const assert = require("node:assert/strict");
const express = require("express");
const test = require("node:test");
const healthRoute = require("../routes/health");

test("health endpoints distinguish liveness from database readiness", async () => {
  const app = express();
  app.use("/api/health", healthRoute);
  const server = app.listen(0, "127.0.0.1");

  try {
    await new Promise((resolve) => server.once("listening", resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/health`;
    const [live, ready, legacy] = await Promise.all([
      fetch(`${baseUrl}/live`),
      fetch(`${baseUrl}/ready`),
      fetch(baseUrl),
    ]);

    assert.equal(live.status, 200);
    assert.equal((await live.json()).status, "live");
    assert.equal(ready.status, 503);
    assert.deepEqual(await ready.json(), {
      status: "not_ready",
      service: "JeevaPulse API",
      database: "disconnected",
    });
    assert.equal(legacy.status, 200);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
