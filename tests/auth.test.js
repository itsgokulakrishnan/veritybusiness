const assert = require("node:assert/strict");
const test = require("node:test");
const { authVerifierSearch, isAllowedAuthEndpoint } = require("../lib/auth-proxy");

test("business auth proxy allows only required Managed Auth operations", () => {
  assert.equal(isAllowedAuthEndpoint("/get-session", "GET"), true);
  assert.equal(isAllowedAuthEndpoint("/sign-up/email", "POST"), true);
  assert.equal(isAllowedAuthEndpoint("/email-otp/verify-email", "POST"), true);
  assert.equal(isAllowedAuthEndpoint("/sign-in/social", "POST"), true);
  assert.equal(isAllowedAuthEndpoint("/sign-out", "POST"), true);
  assert.equal(isAllowedAuthEndpoint("/sign-out", "GET"), false);
  assert.equal(isAllowedAuthEndpoint("/admin/set-role", "POST"), false);
  assert.equal(isAllowedAuthEndpoint("/sign-up/email", "GET"), false);
});

test("OAuth verifier is forwarded only on session lookup", () => {
  assert.equal(
    authVerifierSearch("?neon_auth_session_verifier=opaque-token", "GET"),
    "?neon_auth_session_verifier=opaque-token",
  );
  assert.equal(authVerifierSearch("?other=value", "GET"), null);
  assert.equal(authVerifierSearch("?neon_auth_session_verifier=token", "POST"), null);
  assert.equal(authVerifierSearch("", "GET"), "");
});
