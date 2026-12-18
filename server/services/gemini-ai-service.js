const AppError = require("../utils/app-error");

const requestTimeoutMs = 30000;
const maxInlineDocumentBytes = 15 * 1024 * 1024;

function isGeminiConfigured(environment = process.env) {
  return Boolean(environment.GEMINI_API_KEY?.trim());
}

function providerError(code, message) {
  const error = new AppError(503, message);
  error.aiFailureCode = code;
  return error;
}

function parseGeminiJson(responseBody) {
  const text = responseBody?.candidates?.[0]?.content?.parts
    ?.map((part) => part.text || "")
    .join("")
    .trim();
  if (!text) {
    throw providerError("invalid_response", "Gemini returned no structured analysis");
  }
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Expected a JSON object");
    }
    return parsed;
  } catch {
    throw providerError("invalid_response", "Gemini returned an unreadable structured analysis");
  }
}

async function generateGeminiJson({ prompt, documents = [], environment = process.env }) {
  if (!isGeminiConfigured(environment)) {
    throw providerError(
      "not_configured",
      "Gemini analysis is not configured. Set GEMINI_API_KEY on the server to enable document AI.",
    );
  }
  const totalBytes = documents.reduce((total, document) => total + document.buffer.length, 0);
  if (totalBytes > maxInlineDocumentBytes) {
    throw new AppError(413, "The selected documents exceed Gemini's 15 MB inline-analysis limit");
  }

  const model = environment.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  if (!/^[a-zA-Z0-9._-]{1,80}$/.test(model)) {
    throw new AppError(500, "GEMINI_MODEL contains unsupported characters");
  }
  const parts = [{ text: prompt }];
  for (const document of documents) {
    parts.push({
      inlineData: {
        mimeType: document.mimeType,
        data: document.buffer.toString("base64"),
      },
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), requestTimeoutMs);
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(environment.GEMINI_API_KEY)}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.1 },
        }),
        signal: controller.signal,
      },
    );
    if (!response.ok) {
      throw providerError("provider_unavailable", "Gemini is unavailable. The report remains pending human review.");
    }
    return parseGeminiJson(await response.json());
  } catch (error) {
    if (error.aiFailureCode) {
      throw error;
    }
    throw providerError("provider_unavailable", "Gemini is unavailable. The report remains pending human review.");
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = {
  generateGeminiJson,
  isGeminiConfigured,
  maxInlineDocumentBytes,
  parseGeminiJson,
};
