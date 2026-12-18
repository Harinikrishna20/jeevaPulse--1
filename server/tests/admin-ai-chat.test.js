const assert = require("node:assert/strict");
const test = require("node:test");
const { Hospital } = require("../models/Hospital");
const { answerAdminQuestion } = require("../services/admin-ai-service");

test("AI chat uses Gemini only to classify and returns exact MongoDB query results", async (t) => {
  const originalFetch = global.fetch;
  const originalCountDocuments = Hospital.countDocuments;
  const originalKey = process.env.GEMINI_API_KEY;
  let actualFilter;
  global.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    assert.match(body.contents[0].parts[0].text, /Question:/);
    assert.doesNotMatch(body.contents[0].parts[0].text, /pendingHospitals: 37/);
    return {
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: '{"intent":"pending_hospitals"}' }] } }],
      }),
    };
  };
  process.env.GEMINI_API_KEY = "test-only-gemini-key";
  Hospital.countDocuments = async (filter) => {
    actualFilter = filter;
    return 3;
  };
  t.after(() => {
    global.fetch = originalFetch;
    Hospital.countDocuments = originalCountDocuments;
    if (originalKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalKey;
    }
  });

  const result = await answerAdminQuestion("How many hospitals are awaiting verification?");
  assert.equal(result.intent, "pending_hospitals");
  assert.equal(result.answer, "3 hospital listing(s) are awaiting administrator review.");
  assert.deepEqual(result.facts, { pendingHospitals: 3 });
  assert.deepEqual(actualFilter, {
    isDemo: { $ne: true },
    verificationStatus: "pending",
  });
  assert.match(result.source, /Live MongoDB query/);
});

test("AI chat does not fabricate answers when Gemini is unavailable", async (t) => {
  const originalFetch = global.fetch;
  const originalKey = process.env.GEMINI_API_KEY;
  global.fetch = async () => ({ ok: false, status: 503 });
  process.env.GEMINI_API_KEY = "test-only-gemini-key";
  t.after(() => {
    global.fetch = originalFetch;
    if (originalKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalKey;
    }
  });

  await assert.rejects(answerAdminQuestion("How many hospitals?"),
    (error) => error.statusCode === 503 && /Gemini is unavailable/.test(error.message));
});
