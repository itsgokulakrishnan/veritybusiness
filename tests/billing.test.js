const assert = require("node:assert/strict");
const test = require("node:test");
const {
  billingPeriod,
  normalizeCycle,
  invoiceReference,
  razorpaySignature,
  verifyRazorpayWebhook,
  entitlementValue,
  assertSubscriptionAvailable,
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

test("expired trials, complimentary terms and scheduled cancellations cannot use entitlements", () => {
  const now = new Date("2026-12-20T00:00:00Z");
  assert.throws(
    () => assertSubscriptionAvailable({ status: "trialing", trial_ends_at: "2026-12-19T23:59:59Z" }, now),
    (error) => error.status === 402 && /trial has ended/i.test(error.message),
  );
  assert.throws(
    () => assertSubscriptionAvailable({
      status: "active", is_complimentary: true, complimentary_until: "2026-12-20T00:00:00Z",
    }, now),
    (error) => error.status === 402 && /complimentary subscription period has ended/i.test(error.message),
  );
  assert.throws(
    () => assertSubscriptionAvailable({
      status: "active", cancel_at_period_end: true,
      cancellation_effective_at: "2026-12-19T23:59:59Z",
    }, now),
    (error) => error.status === 402 && /subscription has ended/i.test(error.message),
  );
  assert.doesNotThrow(() => assertSubscriptionAvailable({
    status: "active", cancel_at_period_end: true,
    cancellation_effective_at: "2026-12-21T00:00:00Z",
  }, now));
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
