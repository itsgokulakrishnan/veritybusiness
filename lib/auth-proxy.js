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

module.exports = { authVerifierSearch, isAllowedAuthEndpoint };
