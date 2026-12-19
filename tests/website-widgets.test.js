const assert = require("node:assert/strict");
const test = require("node:test");
const {
  WIDGET_TYPES,
  createInstallationToken,
  getWidgetSignature,
  hashInstallationToken,
  normalizeWidgetConfiguration,
  normalizeWidgetDomain,
  verifyInstallationToken,
  verifyWidgetSignature,
} = require("../lib/website-widgets");

test("widget configurations constrain scope and browser-safe customization", () => {
  const config = normalizeWidgetConfiguration("review_grid", {
    scope: { type: "business" },
    theme: "dark",
    layout: "grid",
    accentColor: "red; background:url(javascript:alert(1))",
    width: 9000,
    maxReviews: -5,
    filter: "verified",
  });
  assert.equal(config.theme, "dark");
  assert.equal(config.accentColor, "#3157d5");
  assert.equal(config.width, 1200);
  assert.equal(config.maxReviews, 1);
  assert.match(config.label, /Verified-purchase/);
  assert.throws(() => normalizeWidgetConfiguration("product_reviews", {
    scope: { type: "business" },
  }), /require a product/);
  assert.throws(() => normalizeWidgetConfiguration("write_review_button", {
    reviewUrl: "javascript:alert(1)",
  }), /HTTPS URL/);
});

test("widget domains are normalized and reject paths or insecure non-local origins", () => {
  assert.equal(normalizeWidgetDomain("HTTPS://Example.COM"), "example.com");
  assert.equal(normalizeWidgetDomain("127.0.0.1:4176"), "127.0.0.1:4176");
  assert.throws(() => normalizeWidgetDomain("example.com/install"), /domain only/);
  assert.throws(() => normalizeWidgetDomain("http://example.com"), /HTTPS/);
  assert.throws(() => normalizeWidgetDomain("user@example.com"), /domain only/);
});

test("published identifiers and installation tokens are cryptographically tenant-bound", () => {
  const secret = "test-widget-signing-secret-with-at-least-32-characters";
  const signature = getWidgetSignature(secret, "20", "8");
  assert.equal(verifyWidgetSignature(secret, "20", "8", signature), true);
  assert.equal(verifyWidgetSignature(secret, "21", "8", signature), false);
  assert.equal(verifyWidgetSignature(secret, "20", "9", signature), false);
  assert.equal(verifyWidgetSignature("too-short", "20", "8", signature), false);
  const token = createInstallationToken();
  const hash = hashInstallationToken(token);
  assert.equal(verifyInstallationToken(token, hash), true);
  assert.equal(verifyInstallationToken(`${token}x`, hash), false);
});

test("the widget library only exposes explicitly supported types", () => {
  assert.equal(WIDGET_TYPES.length, 14);
  assert.ok(WIDGET_TYPES.includes("customer_qa"));
  assert.ok(WIDGET_TYPES.includes("customer_resolution_showcase"));
});
