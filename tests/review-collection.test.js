const assert = require("node:assert/strict");
const test = require("node:test");
const { providerStatus, sendReviewMessage } = require("../lib/review-messaging");
const { openToken, sealToken } = require("../lib/review-worker");

const providerKeys = [
  "PUBLIC_APP_URL",
  "INVITATION_TOKEN_ENCRYPTION_KEY",
  "RESEND_API_KEY",
  "RESEND_FROM_EMAIL",
  "META_WHATSAPP_ACCESS_TOKEN",
  "META_WHATSAPP_PHONE_NUMBER_ID",
  "META_WHATSAPP_TEMPLATE_NAME",
  "MSG91_AUTH_KEY",
  "MSG91_FLOW_ID",
  "MSG91_SENDER_ID",
];

async function withoutProviderConfiguration(run) {
  const saved = Object.fromEntries(providerKeys.map((key) => [key, process.env[key]]));
  providerKeys.forEach((key) => delete process.env[key]);
  try {
    return await run();
  } finally {
    providerKeys.forEach((key) => {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    });
  }
}

test("review message channels remain unavailable when provider credentials are absent", async () => {
  await withoutProviderConfiguration(async () => {
    const status = providerStatus();
    for (const channel of ["email", "whatsapp", "sms"]) {
      assert.equal(status[channel].configured, false);
      assert.ok(status[channel].missing.length > 0);
    }
    await assert.rejects(
      sendReviewMessage({
        channel: "email", recipient: "customer@example.test", customerName: "",
        subject: "Review", body: "Share feedback", reviewUrl: "https://example.test/review",
        unsubscribeUrl: "https://example.test/unsubscribe",
      }),
      (error) => error.code === "PROVIDER_NOT_CONFIGURED",
    );
  });
});

test("invitation and unsubscribe tokens are encrypted at rest", () => {
  const prior = process.env.INVITATION_TOKEN_ENCRYPTION_KEY;
  process.env.INVITATION_TOKEN_ENCRYPTION_KEY = "test-only-encryption-key";
  try {
    const token = "unique-test-token-value";
    const ciphertext = sealToken(token);
    assert.notEqual(ciphertext, token);
    assert.equal(openToken(ciphertext), token);
    const parts = ciphertext.split(".");
    parts[2] = `${parts[2][0] === "A" ? "B" : "A"}${parts[2].slice(1)}`;
    assert.throws(() => openToken(parts.join(".")));
  } finally {
    if (prior === undefined) delete process.env.INVITATION_TOKEN_ENCRYPTION_KEY;
    else process.env.INVITATION_TOKEN_ENCRYPTION_KEY = prior;
  }
});

test("provider configuration requires an absolute public URL and encryption key", async () => {
  await withoutProviderConfiguration(() => {
    process.env.RESEND_API_KEY = "present";
    process.env.RESEND_FROM_EMAIL = "reviews@example.test";
    process.env.PUBLIC_APP_URL = "javascript:alert(1)";
    process.env.INVITATION_TOKEN_ENCRYPTION_KEY = "test";
    assert.equal(providerStatus().email.configured, false);
  });
});
