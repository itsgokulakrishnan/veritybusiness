const htmlEscape = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}[character]));

const hasEncryptionKey = () => Boolean(process.env.INVITATION_TOKEN_ENCRYPTION_KEY);

function providerStatus() {
  let publicUrl = false;
  try {
    const parsed = new URL(process.env.PUBLIC_APP_URL);
    publicUrl = ["http:", "https:"].includes(parsed.protocol) && Boolean(parsed.host) &&
      !parsed.username && !parsed.password;
  } catch {
    publicUrl = false;
  }
  return {
    email: {
      configured: Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL && publicUrl && hasEncryptionKey()),
      missing: [
        !process.env.RESEND_API_KEY && "RESEND_API_KEY",
        !process.env.RESEND_FROM_EMAIL && "RESEND_FROM_EMAIL",
        !publicUrl && "PUBLIC_APP_URL",
        !hasEncryptionKey() && "INVITATION_TOKEN_ENCRYPTION_KEY",
      ].filter(Boolean),
    },
    whatsapp: {
      configured: Boolean(process.env.META_WHATSAPP_ACCESS_TOKEN &&
        process.env.META_WHATSAPP_PHONE_NUMBER_ID &&
        process.env.META_WHATSAPP_TEMPLATE_NAME && publicUrl && hasEncryptionKey()),
      missing: [
        !process.env.META_WHATSAPP_ACCESS_TOKEN && "META_WHATSAPP_ACCESS_TOKEN",
        !process.env.META_WHATSAPP_PHONE_NUMBER_ID && "META_WHATSAPP_PHONE_NUMBER_ID",
        !process.env.META_WHATSAPP_TEMPLATE_NAME && "META_WHATSAPP_TEMPLATE_NAME",
        !publicUrl && "PUBLIC_APP_URL",
        !hasEncryptionKey() && "INVITATION_TOKEN_ENCRYPTION_KEY",
      ].filter(Boolean),
    },
    sms: {
      configured: Boolean(process.env.MSG91_AUTH_KEY && process.env.MSG91_FLOW_ID &&
        process.env.MSG91_SENDER_ID && publicUrl && hasEncryptionKey()),
      missing: [
        !process.env.MSG91_AUTH_KEY && "MSG91_AUTH_KEY",
        !process.env.MSG91_FLOW_ID && "MSG91_FLOW_ID",
        !process.env.MSG91_SENDER_ID && "MSG91_SENDER_ID",
        !publicUrl && "PUBLIC_APP_URL",
        !hasEncryptionKey() && "INVITATION_TOKEN_ENCRYPTION_KEY",
      ].filter(Boolean),
    },
  };
}

async function sendReviewMessage({ channel, recipient, customerName, subject, body, reviewUrl, unsubscribeUrl }) {
  const configuration = providerStatus()[channel];
  if (!configuration?.configured) {
    const error = new Error(`The ${channel} provider is not configured.`);
    error.code = "PROVIDER_NOT_CONFIGURED";
    throw error;
  }

  if (channel === "email") {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL,
        to: [recipient],
        subject,
        html: `<p>${htmlEscape(body).replace(/\n/g, "<br>")}</p><p><a href="${htmlEscape(reviewUrl)}">Share your honest review</a></p><p><a href="${htmlEscape(unsubscribeUrl)}">Unsubscribe</a></p>`,
      }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || typeof result.id !== "string") {
      throw new Error(`Resend rejected the message (HTTP ${response.status}).`);
    }
    return result.id;
  }

  if (channel === "whatsapp") {
    const phoneNumberId = encodeURIComponent(process.env.META_WHATSAPP_PHONE_NUMBER_ID);
    const response = await fetch(
      `https://graph.facebook.com/${process.env.META_WHATSAPP_API_VERSION || "v21.0"}/${phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.META_WHATSAPP_ACCESS_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: recipient,
          type: "template",
          template: {
            name: process.env.META_WHATSAPP_TEMPLATE_NAME,
            language: { code: process.env.META_WHATSAPP_LANGUAGE || "en" },
            components: [{
              type: "body",
              parameters: [
                { type: "text", text: customerName || "there" },
                { type: "text", text: reviewUrl },
                { type: "text", text: unsubscribeUrl },
              ],
            }],
          },
        }),
      },
    );
    const result = await response.json().catch(() => ({}));
    const messageId = result.messages?.[0]?.id;
    if (!response.ok || typeof messageId !== "string") {
      throw new Error(`Meta WhatsApp rejected the message (HTTP ${response.status}).`);
    }
    return messageId;
  }

  const response = await fetch("https://control.msg91.com/api/v5/flow/", {
    method: "POST",
    headers: {
      authkey: process.env.MSG91_AUTH_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      template_id: process.env.MSG91_FLOW_ID,
      sender: process.env.MSG91_SENDER_ID,
      recipients: [{
        mobiles: recipient,
        VAR1: customerName || "there",
        VAR2: reviewUrl,
        VAR3: unsubscribeUrl,
      }],
    }),
  });
  const result = await response.json().catch(() => ({}));
  const messageId = result.request_id || result.message_id;
  if (!response.ok || typeof messageId !== "string") {
    throw new Error(`MSG91 rejected the message (HTTP ${response.status}).`);
  }
  return messageId;
}

module.exports = { providerStatus, sendReviewMessage };
