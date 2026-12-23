const assert = require("node:assert/strict");
const test = require("node:test");
const {
  authVerifierSearch,
  getApplicationOrigin,
  isAllowedAuthEndpoint,
  isSameOriginMutation,
} = require("../lib/auth-proxy");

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

test("same-origin validation uses the forwarded HTTPS scheme behind Vercel", () => {
  const request = {
    headers: {
      origin: "https://veritybusiness.vercel.app",
      host: "veritybusiness.vercel.app",
      "x-forwarded-proto": "https",
    },
    socket: { encrypted: false },
  };
  assert.equal(getApplicationOrigin(request, ""), "https://veritybusiness.vercel.app");
  assert.equal(isSameOriginMutation(request, ""), true);
  assert.equal(isSameOriginMutation({
    ...request,
    headers: { ...request.headers, host: "other.vercel.app" },
  }, ""), false);
  assert.equal(isSameOriginMutation(request, "https://other.example.com"), false);
  assert.equal(isSameOriginMutation(request, "https://veritybusiness.vercel.app/"), true);
});

test("same-origin validation keeps local HTTP and rejects missing or insecure production origins", () => {
  const localRequest = {
    headers: {
      origin: "http://127.0.0.1:4174",
      host: "127.0.0.1:4174",
    },
    socket: { encrypted: false },
  };
  assert.equal(isSameOriginMutation(localRequest, ""), true);
  assert.equal(isSameOriginMutation({
    ...localRequest,
    headers: { ...localRequest.headers, origin: undefined },
  }, ""), false);
  assert.equal(isSameOriginMutation({
    ...localRequest,
    headers: {
      origin: "http://veritybusiness.vercel.app",
      host: "veritybusiness.vercel.app",
      "x-forwarded-proto": "http",
    },
  }, ""), false);
});
