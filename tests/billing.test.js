const assert = require("node:assert/strict");
const test = require("node:test");
const {
  billingPeriod,
  normalizeCycle,
  invoiceReference,
  razorpaySignature,
  verifyRazorpayWebhook,
  entitlementValue,
} = require("../lib/billing");

test("billing cycle and invoice reference helpers are deterministic and safe", () => {
  assert.equal(normalizeCycle("annual"), "annual");
  assert.equal(normalizeCycle("other"), "monthly");
  const now = new Date("2026-12-20T01:00:00Z");
  const period = billingPeriod({}, now);
  assert.equal(period.start.toISOString(), "2026-12-01T00:00:00.000Z");
  assert.equal(period.end.toISOString(), "2027-01-01T00:00:00.000Z");
  assert.match(invoiceReference(42, now), /^VRT-20261220-000042-[A-F0-9]{8}$/);
});

test("entitlement values preserve unlimited, numeric and boolean feature semantics", () => {
  assert.equal(entitlementValue({ entitlements: { locations: -1 } }, "locations"), -1);
  assert.equal(entitlementValue({ entitlements: { team_members: 5 } }, "team_members"), 5);
  assert.equal(entitlementValue({ entitlements: { advanced_analytics: true } }, "advanced_analytics"), true);
  assert.equal(entitlementValue({ entitlements: {} }, "advanced_analytics"), false);
});

test("Razorpay webhook signatures use HMAC-SHA256 and reject tampering", () => {
  const secret = "test-webhook-secret";
  const body = JSON.stringify({ event: "subscription.activated", id: "evt_1" });
  const signature = razorpaySignature(body, secret);
  assert.equal(verifyRazorpayWebhook(body, signature, secret), true);
  assert.equal(verifyRazorpayWebhook(`${body} `, signature, secret), false);
  assert.equal(verifyRazorpayWebhook(body, "wrong", secret), false);
  assert.equal(verifyRazorpayWebhook(body, signature, ""), false);
});
