const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { Pool } = require("pg");
const QRCode = require("qrcode");
const { databaseUrlFromEnv } = require("./lib/database-url");

const publicRoot = path.resolve(__dirname, "public");
const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};
const supportTopics = new Set([
  "Review Moderation & Trust Policy",
  "API & Webhook Integration",
  "Billing & Plan Seats",
  "Branch Verification",
]);
const recordResources = new Set([
  "business_profile",
  "business_locations",
  "reviews",
  "review_responses",
  "review_invitations",
  "qr_codes",
  "feedback",
  "issues",
  "competitors",
  "reputation_tools",
  "widgets",
  "automations",
  "team_members",
  "billing_records",
  "notifications",
  "workspace_settings",
  "verification",
  "onboarding",
]);
const publicReviewAttempts = new Map();
const databaseUrl = databaseUrlFromEnv("DATABASE_URL");
const authBaseUrl = process.env.NEON_AUTH_BASE_URL?.replace(/\/+$/, "");
const pool = databaseUrl
  ? new Pool({
      connectionString: databaseUrl,
      application_name: "verity-business-portal",
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 30000,
      max: 5,
    })
  : null;

function sendJson(response, status, payload) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify(payload));
}

async function readJson(request) {
  if (!request.headers["content-type"]?.startsWith("application/json")) {
    throw Object.assign(new Error("Content-Type must be application/json."), { status: 415 });
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 16 * 1024) {
      throw Object.assign(new Error("Request body must be smaller than 16 KB."), { status: 413 });
    }
    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw Object.assign(new Error("Request body must contain valid JSON."), { status: 400 });
  }
}

async function getUserSession(request) {
  if (!authBaseUrl) throw Object.assign(new Error("Neon Auth is not configured."), { status: 503 });
  if (!request.headers.cookie) return null;

  const result = await fetch(`${authBaseUrl}/get-session`, {
    headers: {
      accept: "application/json",
      cookie: request.headers.cookie,
      origin: `${request.socket.encrypted ? "https" : "http"}://${request.headers.host}`,
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!result.ok) throw new Error(`Neon Auth session check failed (${result.status}).`);
  const session = await result.json();
  return session?.user ? session : null;
}

function isSameOriginMutation(request) {
  if (!request.headers.origin) return true;
  try {
    return new URL(request.headers.origin).host === request.headers.host;
  } catch {
    return false;
  }
}

async function handleAuthProxy(request, response, pathname, search) {
  if (!authBaseUrl) {
    sendJson(response, 503, { error: "Neon Auth is not configured." });
    return;
  }
  if (request.method !== "GET" && !isSameOriginMutation(request)) {
    sendJson(response, 403, { error: "Cross-origin authentication request rejected." });
    return;
  }

  const upstreamPath = pathname.slice("/api/auth".length);
  const headers = new Headers();
  for (const name of ["accept", "content-type", "cookie", "user-agent"]) {
    if (request.headers[name]) headers.set(name, request.headers[name]);
  }
  headers.set(
    "origin",
    request.headers.origin || `${request.socket.encrypted ? "https" : "http"}://${request.headers.host}`,
  );

  try {
    const body = ["GET", "HEAD"].includes(request.method) ? undefined : await readJson(request);
    const upstream = await fetch(`${authBaseUrl}${upstreamPath}${search}`, {
      method: request.method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const responseHeaders = {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    };
    const contentType = upstream.headers.get("content-type");
    if (contentType) responseHeaders["Content-Type"] = contentType;
    const cookies = upstream.headers.getSetCookie?.() || [];
    if (cookies.length) {
      responseHeaders["Set-Cookie"] = cookies.map((cookie) =>
        cookie.replace(/;\s*Domain=[^;]+/i, "").replace(/;\s*Path=[^;]+/i, "; Path=/"),
      );
    }
    response.writeHead(upstream.status, responseHeaders);
    response.end(Buffer.from(await upstream.arrayBuffer()));
  } catch (error) {
    if (error.status) {
      sendJson(response, error.status, { error: error.message });
      return;
    }
    console.error("Neon Auth request failed:", error.message);
    sendJson(response, 502, { error: "Authentication service is temporarily unavailable." });
  }
}

async function handleApi(request, response, pathname, search) {
  if (pathname.startsWith("/api/auth/")) {
    await handleAuthProxy(request, response, pathname, search);
    return;
  }

  if (pathname === "/api/session" && request.method === "GET") {
    try {
      const session = await getUserSession(request);
      sendJson(
        response,
        200,
        session ? { authenticated: true, user: session.user } : { authenticated: false },
      );
    } catch (error) {
      console.error("Session lookup failed:", error.message);
      sendJson(response, 503, { error: "Could not verify the current session." });
    }
    return;
  }

  if (pathname === "/api/qr-codes" && request.method === "POST") {
    if (!pool) {
      sendJson(response, 503, { error: "DATABASE_URL is not configured." });
      return;
    }
    try {
      const session = await getUserSession(request);
      if (!session) {
        sendJson(response, 401, { error: "Sign in to generate workspace QR codes." });
        return;
      }
      if (!isSameOriginMutation(request)) {
        sendJson(response, 403, { error: "Cross-origin request rejected." });
        return;
      }
      const body = await readJson(request);
      const branchName = typeof body.branchName === "string" ? body.branchName.trim() : "";
      const headline = typeof body.headline === "string" ? body.headline.trim() : "";
      if (!branchName || !headline || headline.length > 180) {
        sendJson(response, 400, { error: "Choose a branch and provide callout text under 180 characters." });
        return;
      }

      const existing = await pool.query(
        `SELECT id, data->>'token' AS token
         FROM portal_records
         WHERE owner_user_id = $1 AND resource = 'qr_codes' AND data->>'branchName' = $2
         ORDER BY updated_at DESC
         LIMIT 1`,
        [session.user.id, branchName],
      );
      const token = existing.rows[0]?.token || crypto.randomBytes(24).toString("base64url");
      const origin = request.headers.origin || `${request.socket.encrypted ? "https" : "http"}://${request.headers.host}`;
      const shareUrl = new URL("/write-a-review", origin);
      shareUrl.searchParams.set("token", token);
      const svg = await QRCode.toString(shareUrl.toString(), {
        type: "svg",
        errorCorrectionLevel: "M",
        margin: 2,
        width: 320,
        color: { dark: "#19243A", light: "#FFFFFF" },
      });
      const data = JSON.stringify({ token, branchName, headline, shareUrl: shareUrl.toString() });
      const result = existing.rowCount
        ? await pool.query(
            `UPDATE portal_records SET data = $1::jsonb, updated_at = now()
             WHERE id = $2 AND owner_user_id = $3
             RETURNING id, created_at`,
            [data, existing.rows[0].id, session.user.id],
          )
        : await pool.query(
            `INSERT INTO portal_records (owner_user_id, resource, data)
             VALUES ($1, 'qr_codes', $2::jsonb)
             RETURNING id, created_at`,
            [session.user.id, data],
          );
      sendJson(response, 201, {
        id: result.rows[0].id,
        createdAt: result.rows[0].created_at,
        branchName,
        headline,
        shareUrl: shareUrl.toString(),
        svg,
      });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("QR code generation failed:", error.code || error.message);
      sendJson(response, 503, { error: "QR code could not be generated." });
    }
    return;
  }

  if (pathname === "/api/public/reviews" && request.method === "POST") {
    const now = Date.now();
    const ip = request.socket.remoteAddress || "unknown";
    const prior = publicReviewAttempts.get(ip) || [];
    const recent = prior.filter((timestamp) => now - timestamp < 60000);
    if (recent.length >= 10) {
      sendJson(response, 429, { error: "Too many submissions. Try again in a minute." });
      return;
    }
    recent.push(now);
    publicReviewAttempts.set(ip, recent);

    try {
      if (!pool) {
        sendJson(response, 503, { error: "Review collection is temporarily unavailable." });
        return;
      }
      const body = await readJson(request);
      const token = typeof body.token === "string" ? body.token : "";
      const customerName = typeof body.customerName === "string" ? body.customerName.trim() : "";
      const reviewText = typeof body.reviewText === "string" ? body.reviewText.trim() : "";
      const rating = Number(body.rating);
      if (!/^[A-Za-z0-9_-]{32}$/.test(token)) {
        sendJson(response, 400, { error: "This review link is invalid." });
        return;
      }
      if (!customerName || customerName.length > 100 || !Number.isInteger(rating) || rating < 1 || rating > 5) {
        sendJson(response, 400, { error: "Enter your name and choose a rating from 1 to 5." });
        return;
      }
      if (reviewText.length < 10 || reviewText.length > 5000) {
        sendJson(response, 400, { error: "Review text must be between 10 and 5,000 characters." });
        return;
      }
      const link = await pool.query(
        `SELECT owner_user_id, data->>'branchName' AS branch_name
         FROM portal_records
         WHERE resource = 'qr_codes' AND data->>'token' = $1
         LIMIT 1`,
        [token],
      );
      if (!link.rowCount) {
        sendJson(response, 404, { error: "This review link is no longer active." });
        return;
      }
      const result = await pool.query(
        `INSERT INTO portal_records (owner_user_id, resource, data)
         VALUES ($1, 'reviews', $2::jsonb)
         RETURNING id, created_at`,
        [
          link.rows[0].owner_user_id,
          JSON.stringify({
            customerName,
            rating,
            reviewText,
            branchName: link.rows[0].branch_name,
            source: "QR invitation",
            status: "Pending business review",
          }),
        ],
      );
      sendJson(response, 201, { received: true, id: result.rows[0].id });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Public review submission failed:", error.code || error.message);
      sendJson(response, 503, { error: "Review could not be submitted. Please try again." });
    }
    return;
  }

  if (pathname === "/api/health" && request.method === "GET") {
    if (!pool) {
      sendJson(response, 503, { status: "unavailable", error: "DATABASE_URL is not configured." });
      return;
    }
    try {
      await pool.query("SELECT 1");
      sendJson(response, 200, { status: "ok", service: "postgres" });
    } catch (error) {
      console.error("Postgres health check failed:", error.code || error.message);
      sendJson(response, 503, { status: "unavailable", error: "Postgres connection failed." });
    }
    return;
  }

  if (pathname === "/api/records" && ["GET", "POST"].includes(request.method)) {
    if (!pool) {
      sendJson(response, 503, { error: "DATABASE_URL is not configured." });
      return;
    }
    if (request.method !== "GET" && !isSameOriginMutation(request)) {
      sendJson(response, 403, { error: "Cross-origin request rejected." });
      return;
    }

    try {
      const session = await getUserSession(request);
      if (!session) {
        sendJson(response, 401, { error: "Sign in to access workspace data." });
        return;
      }
      const resource = new URL(request.url, "http://localhost").searchParams.get("resource");
      if (!recordResources.has(resource)) {
        sendJson(response, 400, { error: "Choose a supported portal data resource." });
        return;
      }
      if (request.method === "GET") {
        const result = await pool.query(
          `SELECT id, data, created_at, updated_at
           FROM portal_records
           WHERE owner_user_id = $1 AND resource = $2
           ORDER BY updated_at DESC
           LIMIT 200`,
          [session.user.id, resource],
        );
        sendJson(response, 200, { records: result.rows });
        return;
      }

      const data = await readJson(request);
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        sendJson(response, 400, { error: "Record data must be a JSON object." });
        return;
      }
      if (Buffer.byteLength(JSON.stringify(data)) > 24000) {
        sendJson(response, 413, { error: "Record data is too large." });
        return;
      }
      const result = await pool.query(
        `INSERT INTO portal_records (owner_user_id, resource, data)
         VALUES ($1, $2, $3::jsonb)
         RETURNING id, data, created_at, updated_at`,
        [session.user.id, resource, JSON.stringify(data)],
      );
      sendJson(response, 201, { record: result.rows[0] });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Portal record request failed:", error.code || error.message);
      sendJson(response, 503, { error: "Portal data could not be loaded or saved." });
    }
    return;
  }

  const recordMatch = pathname.match(/^\/api\/records\/([a-z_]+)\/(\d+)$/);
  if (recordMatch && ["PATCH", "DELETE"].includes(request.method)) {
    if (!pool) {
      sendJson(response, 503, { error: "DATABASE_URL is not configured." });
      return;
    }
    if (!isSameOriginMutation(request)) {
      sendJson(response, 403, { error: "Cross-origin request rejected." });
      return;
    }

    try {
      const session = await getUserSession(request);
      if (!session) {
        sendJson(response, 401, { error: "Sign in to access workspace data." });
        return;
      }
      const [, resource, id] = recordMatch;
      if (!recordResources.has(resource)) {
        sendJson(response, 400, { error: "Choose a supported portal data resource." });
        return;
      }
      if (request.method === "DELETE") {
        const result = await pool.query(
          `DELETE FROM portal_records
           WHERE id = $1 AND resource = $2 AND owner_user_id = $3
           RETURNING id`,
          [id, resource, session.user.id],
        );
        if (!result.rowCount) {
          sendJson(response, 404, { error: "Portal record not found." });
          return;
        }
        sendJson(response, 200, { deleted: true });
        return;
      }

      const data = await readJson(request);
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        sendJson(response, 400, { error: "Record data must be a JSON object." });
        return;
      }
      const result = await pool.query(
        `UPDATE portal_records
         SET data = $1::jsonb, updated_at = now()
         WHERE id = $2 AND resource = $3 AND owner_user_id = $4
         RETURNING id, data, created_at, updated_at`,
        [JSON.stringify(data), id, resource, session.user.id],
      );
      if (!result.rowCount) {
        sendJson(response, 404, { error: "Portal record not found." });
        return;
      }
      sendJson(response, 200, { record: result.rows[0] });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Portal record update failed:", error.code || error.message);
      sendJson(response, 503, { error: "Portal data could not be updated." });
    }
    return;
  }

  if (pathname === "/api/support-requests" && request.method === "POST") {
    if (!pool) {
      sendJson(response, 503, { error: "DATABASE_URL is not configured." });
      return;
    }

    try {
      const session = await getUserSession(request);
      if (!session) {
        sendJson(response, 401, { error: "Sign in before contacting support." });
        return;
      }
      const body = await readJson(request);
      const topic = typeof body.topic === "string" ? body.topic.trim() : "";
      const subject = typeof body.subject === "string" ? body.subject.trim() : "";
      const details = typeof body.details === "string" ? body.details.trim() : "";
      if (!supportTopics.has(topic)) {
        sendJson(response, 400, { error: "Choose a valid support topic." });
        return;
      }
      if (subject.length < 3 || subject.length > 160) {
        sendJson(response, 400, { error: "Subject must be between 3 and 160 characters." });
        return;
      }
      if (details.length < 10 || details.length > 5000) {
        sendJson(response, 400, { error: "Details must be between 10 and 5,000 characters." });
        return;
      }

      const result = await pool.query(
        `INSERT INTO business_support_requests (owner_user_id, topic, subject, details)
         VALUES ($1, $2, $3, $4)
         RETURNING id, created_at`,
        [session.user.id, topic, subject, details],
      );
      sendJson(response, 201, {
        id: result.rows[0].id,
        createdAt: result.rows[0].created_at,
      });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Support request could not be saved:", error.code || error.message);
      sendJson(response, 503, { error: "Support request could not be saved. Check the database connection." });
    }
    return;
  }

  sendJson(response, 404, { error: "API route not found." });
}

const server = http.createServer((request, response) => {
  let url;
  try {
    url = new URL(request.url, "http://localhost");
  } catch {
    response.writeHead(400).end("Invalid request URL");
    return;
  }

  if (url.pathname.startsWith("/api/")) {
    void handleApi(request, response, url.pathname, url.search);
    return;
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" }).end("Method not allowed");
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    response.writeHead(400).end("Invalid request path");
    return;
  }

  if (pathname === "/") pathname = "/screens/business_overview_dashboard.html";
  if (pathname === "/write-a-review") pathname = "/screens/write_a_review.html";
  const filePath = path.resolve(publicRoot, `.${pathname}`);
  if (!filePath.startsWith(`${publicRoot}${path.sep}`)) {
    response.writeHead(403).end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      response.writeHead(error.code === "ENOENT" ? 404 : 500).end(
        error.code === "ENOENT" ? "Not found" : "Unable to read requested file",
      );
      return;
    }
    response.writeHead(200, {
      "Content-Type": mimeTypes[path.extname(filePath)] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
    });
    response.end(request.method === "HEAD" ? undefined : content);
  });
});

const port = Number(process.env.PORT) || 4173;
const host = process.env.HOST || "127.0.0.1";
server.listen(port, host, () => {
  console.log(`Verity Business Portal running at http://${host}:${port}`);
  console.log(pool ? "Postgres integration enabled." : "Postgres integration disabled (DATABASE_URL missing).");
});

function shutdown() {
  server.close(() => {
    if (pool) void pool.end().finally(() => process.exit(0));
    else process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
