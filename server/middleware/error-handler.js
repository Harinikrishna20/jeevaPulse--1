function errorHandler(error, _request, response, _next) {
  if (error.code === "LIMIT_FILE_SIZE" || error.code === "LIMIT_FILE_COUNT") {
    return response.status(413).json({ error: "Upload up to 3 documents, each 5 MB or smaller" });
  }
  if (error.code === "LIMIT_UNEXPECTED_FILE" || error.code === "LIMIT_FIELD_COUNT") {
    return response.status(400).json({ error: "Upload documents using the documents field only" });
  }
  if (error.type === "entity.parse.failed") {
    return response.status(400).json({ error: "Request body contains invalid JSON" });
  }

  if (error.type === "entity.too.large") {
    return response.status(413).json({ error: "Request body is too large" });
  }

  if (error.code === 11000) {
    if (error.keyPattern?.email) {
      return response.status(409).json({ error: "An account with this email already exists" });
    }
    if (error.keyPattern?.request && error.keyPattern?.donor) {
      return response.status(409).json({ error: "You have already responded to this request" });
    }
    return response.status(409).json({ error: "This record already exists" });
  }

  if (error.name === "ValidationError") {
    return response.status(400).json({ error: "The submitted account data is invalid" });
  }

  if (error.statusCode && error.statusCode < 500) {
    return response.status(error.statusCode).json({ error: error.message });
  }

  console.error("API request failed:", error);
  return response.status(error.statusCode || 500).json({
    error: error.statusCode === 503 ? error.message : "Internal server error",
  });
}

module.exports = { errorHandler };
