const allowedEndpoints = new Map([
  ["get-session", "GET"],
  ["email-otp/send-verification-otp", "POST"],
  ["email-otp/verify-email", "POST"],
  ["request-password-reset", "POST"],
  ["reset-password", "POST"],
  ["sign-in/email", "POST"],
  ["sign-in/social", "POST"],
  ["sign-out", "POST"],
  ["sign-up/email", "POST"],
]);

function isAllowedAuthEndpoint(path, method) {
  return allowedEndpoints.get(path.replace(/^\//, "")) === method;
}

function getApplicationOrigin(request, publicAppUrl = process.env.PUBLIC_APP_URL) {
  if (publicAppUrl) {
    try {
      return new URL(publicAppUrl).origin;
    } catch {
      return null;
    }
  }
  const forwardedProtocol = request.headers["x-forwarded-proto"];
  const protocol = typeof forwardedProtocol === "string"
    ? forwardedProtocol.split(",")[0].trim().toLowerCase()
    : "";
  const scheme = protocol === "https" || protocol === "http"
    ? `${protocol}:`
    : request.socket.encrypted ? "https:" : "http:";
  if (!request.headers.host) return null;
  try {
    return new URL(`${scheme}//${request.headers.host}`).origin;
  } catch {
    return null;
  }
}

function isSameOriginMutation(request, publicAppUrl = process.env.PUBLIC_APP_URL) {
  if (!request.headers.origin) return false;
  try {
    const origin = new URL(request.headers.origin);
    if (origin.protocol !== "https:" && origin.hostname !== "localhost" && origin.hostname !== "127.0.0.1") {
      return false;
    }
    return origin.origin === getApplicationOrigin(request, publicAppUrl);
  } catch {
    return false;
  }
}

function authVerifierSearch(search, method) {
  const params = new URLSearchParams(search);
  if (!params.size) return "";
  if (
    method !== "GET" ||
    params.size !== 1 ||
    !params.has("neon_auth_session_verifier") ||
    params.get("neon_auth_session_verifier").length > 4096
  ) {
    return null;
  }
  return `?${new URLSearchParams([[
    "neon_auth_session_verifier",
    params.get("neon_auth_session_verifier"),
  ]])}`;
}

module.exports = {
  authVerifierSearch,
  getApplicationOrigin,
  isAllowedAuthEndpoint,
  isSameOriginMutation,
};
