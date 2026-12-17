function parsePort(value) {
  if (value === undefined || String(value).trim() === "") {
    return 5000;
  }
  const portText = String(value).trim();
  const port = Number(portText);
  if (!/^\d+$/.test(portText) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be a whole number between 1 and 65535.");
  }
  return port;
}

function validateRuntimeConfig(environment = process.env) {
  if (environment.NODE_ENV !== "production") {
    return;
  }

  const errors = [];
  if (environment.DEMO_DATA_ENABLED === "true") {
    errors.push("DEMO_DATA_ENABLED must be false in production");
  }
  if (!environment.MONGODB_URI?.trim() || environment.MONGODB_URI !== environment.MONGODB_URI.trim()) {
    errors.push("MONGODB_URI is required");
  }
  if (!environment.JWT_SECRET?.trim() || Buffer.byteLength(environment.JWT_SECRET, "utf8") < 32) {
    errors.push("JWT_SECRET must be at least 32 bytes");
  }
  if (!environment.CLIENT_ORIGIN) {
    errors.push("CLIENT_ORIGIN must be an HTTPS origin");
  } else {
    let originIsValid = false;
    try {
      const origin = new URL(environment.CLIENT_ORIGIN);
      originIsValid = origin.protocol === "https:"
        && origin.origin === environment.CLIENT_ORIGIN
        && !origin.username
        && !origin.password;
    } catch {
      originIsValid = false;
    }
    if (!originIsValid) {
      errors.push("CLIENT_ORIGIN must be an HTTPS origin without a path");
    }
  }

  if (errors.length > 0) {
    throw new Error(`Invalid production configuration: ${errors.join("; ")}.`);
  }
}

module.exports = { parsePort, validateRuntimeConfig };
