const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const widgetScript = path.resolve(__dirname, "../../public/verity-widget.js");
const sampleHtml = path.resolve(__dirname, "website-widget-sample.html");
const sampleOrigin = "http://127.0.0.1:4376";
const servicePort = Number(process.env.WIDGET_SERVICE_PORT || 4375);
const samplePort = Number(process.env.SAMPLE_SITE_PORT || 4376);
const installations = new Map([
  ["1:101", { token: "fixture_installation_token_1111111111", signature: "fixture_signature_111111111111", verified: false }],
  ["2:202", { token: "fixture_installation_token_2222222222", signature: "fixture_signature_222222222222", verified: false }],
]);
const events = [];
let reviewBody = '<img src=x onerror=window.__widgetXss=1><script>window.__widgetXss=2</script>Fixture review';

function sendJson(response, status, value, origin = null) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...(origin ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {}),
  });
  response.end(JSON.stringify(value));
}

async function readJson(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

const widgetServer = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host}`);
  if (url.pathname === "/verity-widget.js" && request.method === "GET") {
    response.writeHead(200, {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    response.end(fs.readFileSync(widgetScript));
    return;
  }
  if (url.pathname === "/test/state" && request.method === "GET") {
    sendJson(response, 200, { installations: Object.fromEntries(installations), events, reviewBody });
    return;
  }
  if (url.pathname === "/test/update" && request.method === "POST") {
    reviewBody = (await readJson(request)).reviewBody;
    sendJson(response, 200, { updated: true });
    return;
  }

  const match = url.pathname.match(/^\/api\/public\/widgets\/(\d+)(\/events)?$/);
  if (!match) {
    sendJson(response, 404, { error: "Not found" });
    return;
  }
  const widgetId = match[1];
  const origin = request.headers.origin;
  const installationId = url.searchParams.get("installationId");
  const installation = installations.get(`${widgetId}:${installationId}`);
  if (
    origin !== sampleOrigin ||
    !installation ||
    url.searchParams.get("signature") !== installation.signature ||
    url.searchParams.get("token") !== installation.token
  ) {
    sendJson(response, 403, { error: "Sample installation verification failed." }, origin === sampleOrigin ? origin : null);
    return;
  }
  installation.verified = true;
  if (match[2]) {
    const body = new URLSearchParams(await new Promise((resolve) => {
      let raw = "";
      request.setEncoding("utf8");
      request.on("data", (chunk) => { raw += chunk; });
      request.on("end", () => resolve(raw));
    }));
    events.push({ widgetId, installationId, eventType: body.get("eventType"), origin });
    sendJson(response, 202, { accepted: true }, origin);
    return;
  }
  const isCompact = widgetId === "1";
  sendJson(response, 200, {
    widget: {
      type: isCompact ? "compact_rating" : "review_grid",
      configuration: {
        theme: "light",
        font: "system",
        layout: isCompact ? "compact" : "grid",
        accentColor: "#3157d5",
        backgroundColor: "#ffffff",
        textColor: "#202124",
        borderRadius: 12,
        spacing: 16,
        width: 720,
        maxReviews: 4,
        showDate: true,
        showVerified: true,
        showResponses: true,
        showMedia: true,
      },
    },
    businessName: "Sample Fixture Business",
    profileUrl: "https://example.test/public-profile",
    reviewUrl: null,
    reviewCount: 1,
    averageRating: 4.5,
    verifiedReviewCount: 1,
    displayLabel: "",
    reviews: [{
      id: 501,
      rating: 5,
      title: "Test-only review",
      body: reviewBody,
      createdAt: "2026-01-01T00:00:00.000Z",
      verifiedPurchase: true,
      verificationMethod: "merchant_order_match",
      businessResponse: "Thank you for the test feedback.",
      media: [],
      sourceUrl: "https://example.test/public-profile#review-501",
    }],
    questions: [],
    experienceDimensions: [],
  }, origin);
});

const sampleServer = http.createServer((request, response) => {
  if (request.url === "/" || request.url === "/index.html") {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    response.end(fs.readFileSync(sampleHtml));
    return;
  }
  response.writeHead(404);
  response.end("Not found");
});

widgetServer.listen(servicePort, "127.0.0.1");
sampleServer.listen(samplePort, "127.0.0.1");

function close() {
  widgetServer.close();
  sampleServer.close();
}

process.on("SIGINT", close);
process.on("SIGTERM", close);
