const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { Pool } = require("pg");
const QRCode = require("qrcode");
const { databaseUrlFromEnv } = require("./lib/database-url");
const { addWorkspaceLoadingGate } = require("./lib/page-rendering");
const { isBusinessWorkspaceAccessible } = require("./lib/workspace-access");
const { handleCollectionApi } = require("./lib/collection-api");
const { providerStatus } = require("./lib/review-messaging");
const {
  authVerifierSearch,
  getApplicationOrigin,
  isAllowedAuthEndpoint,
  isSameOriginMutation,
} = require("./lib/auth-proxy");
const { getAnalyticsData, reportDataForType } = require("./lib/analytics");
const { toCsv, toPdf } = require("./lib/analytics-export");
const { syncPublicBusinessListing } = require("./lib/public-business-listing");
const { processReviewMessageJobs, sealToken, tokenDigest } = require("./lib/review-worker");
const { processReviewAutomations } = require("./lib/review-automation-worker");
const {
  assertEvidenceStorageEnabled,
  checkR2Buckets,
  deletePrivateObject,
  getObjectMetadata,
  promoteStagedObject,
  readPrivateObject,
  signStagedUpload,
} = require("./lib/r2-storage");
const { pingClamAv, scanBuffer } = require("./lib/clamav");
const {
  sanitizeFileName,
  validatePrivateEvidence,
} = require("./lib/evidence-validation");
const {
  handleCatalogRequest,
  normalizeEmail,
  normalizePhone,
  upsertCustomerFromSubmission,
} = require("./lib/catalog-api");
const {
  WIDGET_TYPES,
  createInstallationToken,
  getWidgetContent,
  getWidgetOptions,
  getWidgetSignature,
  hashInstallationToken,
  normalizeWidgetConfiguration,
  normalizeWidgetDomain,
  verifyInstallationToken,
  verifyWidgetSignature,
} = require("./lib/website-widgets");
const {
  BILLING_FEATURES,
  assertEntitlement,
  ensureSubscription,
  getUsage,
  invoiceReference,
  normalizeCycle,
  recordUsage,
  verifyRazorpayWebhook,
} = require("./lib/billing");

const publicRoot = path.resolve(__dirname, "public");
const publicScreenPages = new Set([
  "business_login",
  "business_signup",
  "reset_password",
  "write_a_review",
]);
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
const publicQuestionAttempts = new Map();
const publicWidgetAttempts = new Map();
const authAttempts = new Map();
const apiMutationAttempts = new Map();
const reviewAutomationTriggers = new Set(["order_fulfilled", "product_delivered", "service_completed"]);
const reviewAutomationActions = new Set(["send_review_invitation"]);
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
if (pool) {
  pool.on("connect", (client) => {
    client.on("error", (error) => {
      console.error("Postgres client connection failed:", error.code || error.message);
    });
  });
  pool.on("error", (error) => {
    console.error("Postgres idle client failed:", error.code || error.message);
  });
}

function sendJson(response, status, payload) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Frame-Options": "DENY",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  });
  response.end(JSON.stringify(payload));
}

function isMissingDatabaseSchema(error) {
  return error?.code === "42P01" || error?.code === "42703";
}

function sendPublicWidgetJson(response, status, payload, origin, cacheControl = "no-store") {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": cacheControl,
    "X-Content-Type-Options": "nosniff",
    "Vary": "Origin",
  };
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  response.writeHead(status, headers);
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
  if (!request.headers.cookie) return null;
  if (!authBaseUrl) throw Object.assign(new Error("Neon Auth is not configured."), { status: 503 });

  const result = await fetch(`${authBaseUrl}/get-session`, {
    headers: {
      accept: "application/json",
      cookie: request.headers.cookie,
      origin: getApplicationOrigin(request),
    },
    signal: AbortSignal.timeout(8000),
  });
  if (result.status === 401 || result.status === 403) return null;
  if (!result.ok) throw new Error(`Neon Auth session check failed (${result.status}).`);
  const session = await result.json();
  return session?.user ? session : null;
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
  if (!isAllowedAuthEndpoint(upstreamPath, request.method)) {
    sendJson(response, 404, { error: "Authentication endpoint is not available." });
    return;
  }
  const upstreamSearch = authVerifierSearch(search, request.method);
  if (upstreamSearch === null) {
    sendJson(response, 400, { error: "Authentication request query is invalid." });
    return;
  }
  if (request.method !== "GET") {
    const ip = request.socket.remoteAddress || "unknown";
    const key = `${ip}:${upstreamPath}`;
    const now = Date.now();
    const recent = (authAttempts.get(key) || []).filter((timestamp) => now - timestamp < 60000);
    const sensitivePath = /sign-in|login|password|reset|sign-up|signup|verify/i.test(upstreamPath);
    const limit = sensitivePath ? 10 : 30;
    if (recent.length >= limit) {
      sendJson(response, 429, { error: "Too many authentication requests. Try again later." });
      return;
    }
    recent.push(now);
    authAttempts.set(key, recent);
  }
  const headers = new Headers();
  for (const name of ["accept", "content-type", "cookie", "user-agent"]) {
    if (request.headers[name]) headers.set(name, request.headers[name]);
  }
  headers.set(
    "origin",
    request.headers.origin || getApplicationOrigin(request),
  );

  try {
    const body = ["GET", "HEAD"].includes(request.method) ? undefined : await readJson(request);
    const upstream = await fetch(`${authBaseUrl}${upstreamPath}${upstreamSearch}`, {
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

function slugifyWorkspaceName(name) {
  const slug = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
  return slug || "business";
}

async function requireWorkspaceAccess(database, userId, workspaceId, allowedRoles = null) {
  const result = await database.query(
    `SELECT w.id, w.owner_user_id, w.name, w.slug, w.status,
            m.role, m.status AS membership_status
     FROM business_workspaces w
     JOIN workspace_memberships m ON m.workspace_id = w.id
     WHERE w.id = $1 AND m.user_id = $2
     LIMIT 1`,
    [workspaceId, userId],
  );
  const workspace = result.rows[0];
  if (!workspace || !isBusinessWorkspaceAccessible(workspace.status, workspace.membership_status)) return null;
  if (allowedRoles && !allowedRoles.includes(workspace.role)) return null;
  return workspace;
}

async function requireWorkspacePermission(database, userId, workspaceId, permission) {
  const result = await database.query(
    `SELECT m.role
     FROM workspace_memberships m
     JOIN business_workspaces w ON w.id = m.workspace_id
     WHERE m.workspace_id = $1
       AND m.user_id = $2
       AND m.status = 'active'
       AND w.status = 'active'
       AND NOT EXISTS (
         SELECT 1
         FROM platform_admin_workspace_restrictions restriction
         WHERE restriction.workspace_id = w.id
           AND restriction.permission = $3
           AND restriction.revoked_at IS NULL
           AND (restriction.expires_at IS NULL OR restriction.expires_at > now())
       )
     LIMIT 1`,
    [workspaceId, userId, permission],
  );
  if (!result.rowCount) return null;
  const permissionResult = await database.query(
    `SELECT 1
     FROM workspace_role_permissions
     WHERE role = $1 AND permission = $2`,
    [result.rows[0].role, permission],
  );
  return permissionResult.rowCount ? result.rows[0].role : null;
}

async function resolveActiveWorkspace(database, userId, requestedWorkspaceId) {
  if (requestedWorkspaceId !== undefined && requestedWorkspaceId !== null && requestedWorkspaceId !== "") {
    const workspace = await requireWorkspaceAccess(database, userId, requestedWorkspaceId);
    return workspace ? { workspace, workspaceId: String(workspace.id) } : null;
  }
  const active = await database.query(
    `SELECT a.workspace_id, w.name, w.slug, w.status, m.role
     FROM account_active_workspaces a
     JOIN business_workspaces w ON w.id = a.workspace_id
     JOIN workspace_memberships m ON m.workspace_id = w.id AND m.user_id = $1
     WHERE a.user_id = $1
       AND m.status = 'active'
       AND w.status = 'active'
     LIMIT 1`,
    [userId],
  );
  if (active.rowCount) return { workspace: active.rows[0], workspaceId: String(active.rows[0].workspace_id) };

  const fallback = await database.query(
    `SELECT w.id AS workspace_id, w.name, w.slug, w.status, m.role
     FROM workspace_memberships m
     JOIN business_workspaces w ON w.id = m.workspace_id
     WHERE m.user_id = $1
       AND m.status = 'active'
       AND w.status = 'active'
     ORDER BY w.created_at, w.id
     LIMIT 1`,
    [userId],
  );
  if (!fallback.rowCount) return null;
  await database.query(
    `INSERT INTO account_active_workspaces (user_id, workspace_id)
     VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE
       SET workspace_id = EXCLUDED.workspace_id, updated_at = now()`,
    [userId, fallback.rows[0].workspace_id],
  );
  return { workspace: fallback.rows[0], workspaceId: String(fallback.rows[0].workspace_id) };
}

function requestedWorkspaceId(request) {
  return request.headers["x-workspace-id"] ||
    new URL(request.url, "http://localhost").searchParams.get("workspaceId");
}

async function writeAudit(database, { workspaceId, actorUserId, action, resource, resourceId, metadata = {} }) {
  if (!workspaceId) return;
  await database.query(
    `INSERT INTO audit_logs
       (workspace_id, actor_user_id, action, resource, resource_id, metadata)
     VALUES ($1, $2, $3, NULLIF($4, ''), NULLIF($5, ''), $6::jsonb)`,
    [workspaceId, actorUserId || null, action, resource || "", resourceId ? String(resourceId) : "", JSON.stringify(metadata)],
  );
}

async function writeWorkspaceNotification(database, { workspaceId, category, title, body = "", href = "" }) {
  await database.query(
    `INSERT INTO workspace_notifications (workspace_id, category, title, body, href)
     VALUES ($1, $2, $3, NULLIF($4, ''), NULLIF($5, ''))`,
    [workspaceId, category, title, body, href],
  );
}

async function withDatabaseTransaction(database, run) {
  const client = await database.connect();
  try {
    await client.query("BEGIN");
    const result = await run(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      console.error("Database transaction rollback failed:", rollbackError.code || rollbackError.message);
    }
    throw error;
  } finally {
    client.release();
  }
}

function getApplicationBaseUrl(request) {
  const configured = process.env.PUBLIC_APP_URL;
  const fallback = `${request.socket.encrypted ? "https" : "http"}://${request.headers.host || "localhost"}`;
  let url;
  try {
    url = new URL(configured || fallback);
  } catch {
    throw Object.assign(new Error("PUBLIC_APP_URL must be a valid HTTPS origin."), { status: 503 });
  }
  if (
    (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") ||
    url.username || url.password || url.pathname !== "/" || url.search || url.hash
  ) {
    throw Object.assign(new Error("PUBLIC_APP_URL must be a valid HTTPS origin."), { status: 503 });
  }
  return url.origin;
}

function createWidgetEmbedCode(baseUrl, widgetId, signature, installationId, token) {
  const src = `${baseUrl}/verity-widget.js`;
  return `<script async src="${src}" data-widget-id="${widgetId}" data-signature="${signature}" data-installation-id="${installationId}" data-installation-token="${token}"></script>`;
}

async function readForm(request, maxBytes = 2048) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBytes) throw Object.assign(new Error("Request body is too large."), { status: 413 });
    chunks.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
}

async function handlePublicWidgetRequest(request, response, pathname, search) {
  const match = pathname.match(/^\/api\/public\/widgets\/(\d+)(\/events)?$/);
  if (!match) return false;
  if (!pool) {
    sendJson(response, 503, { error: "Public widgets are temporarily unavailable." });
    return true;
  }
  const [, widgetId, isEventsPath] = match;
  const origin = request.headers.origin;
  let normalizedOrigin;
  try {
    if (!origin) throw new Error("Missing Origin header");
    const parsedOrigin = new URL(origin);
    if (parsedOrigin.protocol !== "https:" && parsedOrigin.hostname !== "localhost" && parsedOrigin.hostname !== "127.0.0.1") {
      throw new Error("Widget origin must use HTTPS");
    }
    normalizedOrigin = parsedOrigin.host.toLowerCase();
  } catch {
    sendJson(response, 403, { error: "Widget requests must come from a registered website." });
    return true;
  }

  const now = Date.now();
  const clientIp = request.socket.remoteAddress || "unknown";
  const attempts = (publicWidgetAttempts.get(clientIp) || []).filter((timestamp) => now - timestamp < 60000);
  if (attempts.length >= 180) {
    sendPublicWidgetJson(response, 429, { error: "Widget request limit reached." }, origin);
    return true;
  }
  attempts.push(now);
  publicWidgetAttempts.set(clientIp, attempts);

  try {
    if (!["GET", "POST"].includes(request.method) || (isEventsPath && request.method !== "POST") || (!isEventsPath && request.method !== "GET")) {
      sendJson(response, 405, { error: "Method not allowed." });
      return true;
    }
    const secret = process.env.WIDGET_SIGNING_SECRET;
    if (!secret || secret.length < 32) {
      sendPublicWidgetJson(response, 503, { error: "Widget publishing is not configured." }, origin);
      return true;
    }
    const params = new URLSearchParams(search);
    const installationId = params.get("installationId") || "";
    const token = params.get("token") || "";
    const signature = params.get("signature") || "";
    const installed = await pool.query(
      `SELECT w.id, w.workspace_id, w.widget_type, w.configuration, w.status AS widget_status,
              i.id AS installation_id, i.domain, i.status AS installation_status,
              i.verification_token_hash
       FROM business_widgets w
       JOIN widget_installations i
         ON i.workspace_id = w.workspace_id AND i.widget_id = w.id
       WHERE w.id = $1 AND w.status = 'published' AND i.id = $2
       LIMIT 1`,
      [widgetId, installationId],
    );
    if (!installed.rowCount) {
      sendPublicWidgetJson(response, 404, { error: "Widget is unavailable." }, origin);
      return true;
    }
    const widget = installed.rows[0];
    if (
      !verifyWidgetSignature(secret, widget.workspace_id, widget.id, signature) ||
      !verifyInstallationToken(token, widget.verification_token_hash)
    ) {
      sendPublicWidgetJson(response, 404, { error: "Widget is unavailable." }, origin);
      return true;
    }
    if (widget.domain.toLowerCase() !== normalizedOrigin) {
      sendPublicWidgetJson(response, 403, { error: "This website is not registered for the widget." }, origin);
      return true;
    }
    if (!["pending", "verified", "active"].includes(widget.installation_status)) {
      sendPublicWidgetJson(response, 404, { error: "Widget installation is disabled." }, origin);
      return true;
    }
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Vary", "Origin");
    if (isEventsPath) {
      const event = await readForm(request);
      const eventType = event.get("eventType") || "";
      if (!["impression", "review_interaction", "profile_click", "write_review_click"].includes(eventType)) {
        sendPublicWidgetJson(response, 400, { error: "Unsupported widget event." }, origin);
        return true;
      }
      await pool.query(
        `INSERT INTO widget_events
           (workspace_id, widget_id, installation_id, event_type, referrer_domain)
         VALUES ($1, $2, $3, $4, $5)`,
        [widget.workspace_id, widget.id, widget.installation_id, eventType, normalizedOrigin],
      );
      await pool.query(
        `UPDATE widget_installations SET status = 'active',
           verified_at = COALESCE(verified_at, now()), last_seen_at = now(), updated_at = now()
         WHERE workspace_id = $1 AND id = $2`,
        [widget.workspace_id, widget.installation_id],
      );
      sendPublicWidgetJson(response, 202, { accepted: true }, origin);
      return true;
    }
    const baseUrl = getApplicationBaseUrl(request);
    const content = await getWidgetContent(pool, widget.workspace_id, widget.widget_type, widget.configuration, baseUrl);
    await pool.query(
      `UPDATE widget_installations SET status = 'active',
         verified_at = COALESCE(verified_at, now()), last_seen_at = now(), updated_at = now()
       WHERE workspace_id = $1 AND id = $2`,
      [widget.workspace_id, widget.installation_id],
    );
    sendPublicWidgetJson(response, 200, content, origin, "public, max-age=30, stale-while-revalidate=30");
  } catch (error) {
    if (error.status) {
      sendPublicWidgetJson(response, error.status, { error: error.message }, origin);
      return true;
    }
    console.error("Public widget request failed:", error.code || error.message);
    sendPublicWidgetJson(response, 503, { error: "Widget data could not be loaded." }, origin);
  }
  return true;
}

async function handleApi(request, response, pathname, search) {
  if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method) &&
      pathname !== "/api/public/billing/webhooks/razorpay") {
    const ip = request.socket.remoteAddress || "unknown";
    const now = Date.now();
    const recent = (apiMutationAttempts.get(ip) || []).filter((timestamp) => now - timestamp < 60000);
    if (recent.length >= 120) {
      sendJson(response, 429, { error: "Too many API mutations. Try again later." });
      return;
    }
    recent.push(now);
    apiMutationAttempts.set(ip, recent);
  }
  if (pathname === "/api/public/billing/webhooks/razorpay" && request.method === "POST") {
    if (!pool) {
      sendJson(response, 503, { error: "Billing database is temporarily unavailable." });
      return;
    }
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret) {
      sendJson(response, 503, { error: "Razorpay webhook secret is not configured." });
      return;
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > 1024 * 1024) {
        sendJson(response, 413, { error: "Webhook payload is too large." });
        return;
      }
      chunks.push(chunk);
    }
    const rawBody = Buffer.concat(chunks).toString("utf8");
    const signature = request.headers["x-razorpay-signature"] || "";
    if (!verifyRazorpayWebhook(rawBody, signature, secret)) {
      sendJson(response, 401, { error: "Invalid Razorpay webhook signature." });
      return;
    }
    let payload;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      sendJson(response, 400, { error: "Webhook payload must be valid JSON." });
      return;
    }
    const eventId = typeof payload.event_id === "string" && payload.event_id
      ? payload.event_id
      : typeof payload.id === "string" && payload.id
        ? payload.id
        : "";
    if (!eventId) {
      sendJson(response, 400, { error: "Razorpay webhook event ID is missing." });
      return;
    }
    const digest = crypto.createHash("sha256").update(rawBody).digest("hex");
    try {
      const eventType = typeof payload.event === "string" ? payload.event : "unknown";
      const subscriptionEntity =
        payload.payload?.subscription?.entity ||
        payload.payload?.subscription ||
        {};
      const providerSubscriptionRef =
        typeof subscriptionEntity.id === "string" ? subscriptionEntity.id : "";
      const notes =
        subscriptionEntity.notes && typeof subscriptionEntity.notes === "object"
          ? subscriptionEntity.notes
          : {};
      const noteWorkspaceId = notes.workspaceId;
      let workspaceId = null;
      if (/^\d+$/.test(String(noteWorkspaceId || ""))) {
        workspaceId = Number(noteWorkspaceId);
        const owned = await pool.query(
          "SELECT id FROM business_workspaces WHERE id=$1 AND status<> 'deleted'",
          [workspaceId],
        );
        if (!owned.rowCount) workspaceId = null;
      }
      if (!workspaceId && providerSubscriptionRef) {
        const matched = await pool.query(
          "SELECT workspace_id FROM workspace_subscriptions WHERE provider_subscription_ref=$1 LIMIT 1",
          [providerSubscriptionRef],
        );
        if (matched.rowCount) workspaceId = matched.rows[0].workspace_id;
      }

      await withDatabaseTransaction(pool, async (client) => {
        const inserted = await client.query(
          `INSERT INTO billing_webhook_events
             (provider, provider_event_id, workspace_id, event_type, payload_digest)
           VALUES ('razorpay',$1,NULLIF($2,0),$3,$4)
           ON CONFLICT (provider, provider_event_id) DO NOTHING
           RETURNING id`,
          [eventId, workspaceId, eventType, digest],
        );
        if (!inserted.rowCount) return;
        if (!workspaceId) {
          await client.query(
            `UPDATE billing_webhook_events
             SET processing_error='No tenant could be safely associated with the event.',
                 processed=false
             WHERE id=$1`,
            [inserted.rows[0].id],
          );
          return;
        }

        if (eventType === "subscription.activated" ||
            eventType === "subscription.charged" ||
            eventType === "subscription.completed") {
          await client.query(
            `UPDATE workspace_subscriptions
             SET status='active',
                 provider_subscription_ref=COALESCE(NULLIF($3,''),provider_subscription_ref),
                 current_period_end=CASE
                   WHEN $4::timestamptz IS NOT NULL THEN $4::timestamptz
                   ELSE current_period_end END,
                 grace_ends_at=NULL,
                 is_complimentary=false,
                 complimentary_until=NULL,
                 cancel_at_period_end=false,
                 cancellation_effective_at=NULL,
                 updated_at=now()
             WHERE workspace_id=$1`,
            [
              workspaceId,
              null,
              providerSubscriptionRef,
              subscriptionEntity.current_end ? new Date(subscriptionEntity.current_end * 1000) : null,
            ],
          );
        } else if (eventType === "subscription.cancelled" ||
                   eventType === "subscription.halted") {
          await client.query(
            `UPDATE workspace_subscriptions
             SET status=$2,
                 cancel_at_period_end=CASE WHEN $3=true THEN true ELSE cancel_at_period_end END,
                 cancellation_effective_at=COALESCE(cancellation_effective_at,now()),
                 updated_at=now()
             WHERE workspace_id=$1`,
            [workspaceId, eventType === "subscription.halted" ? "past_due" : "cancelled", eventType === "subscription.cancelled"],
          );
        } else if (eventType === "payment.failed") {
          await client.query(
            `UPDATE workspace_subscriptions
             SET status='past_due',
                 grace_ends_at=COALESCE(grace_ends_at,now() + interval '7 days'),
                 updated_at=now()
             WHERE workspace_id=$1`,
            [workspaceId],
          );
        }

        const paymentEntity = payload.payload?.payment?.entity;
        if (paymentEntity?.id && ["payment.captured", "payment.authorized", "subscription.charged"].includes(eventType)) {
          const amountMinor = Number(paymentEntity.amount);
          await client.query(
            `INSERT INTO billing_records_phase8
               (workspace_id, kind, amount_minor, currency, status, provider_reference,
                provider_event_id, idempotency_key, metadata)
             VALUES ($1,'payment',$2,COALESCE(NULLIF($3,''),'INR'),
                     'completed',$4,$5,$5,$6::jsonb)
             ON CONFLICT (workspace_id, provider_event_id) WHERE provider_event_id IS NOT NULL DO NOTHING`,
            [
              workspaceId,
              Number.isFinite(amountMinor) && amountMinor >= 0 ? amountMinor : 0,
              typeof paymentEntity.currency === "string" ? paymentEntity.currency : "INR",
              String(paymentEntity.id),
              eventId,
              JSON.stringify({ source: "razorpay_webhook", eventType }),
            ],
          );
        }

        if (eventType === "refund.processed" || eventType === "refund.created") {
          const refund = payload.payload?.refund?.entity;
          if (refund?.id) {
            const paymentReference = typeof refund.payment_id === "string" ? refund.payment_id : "";
            if (!paymentReference) throw new Error("Refund event has no associated payment reference.");
            const payment = await client.query(
              `SELECT id
               FROM billing_records_phase8
               WHERE workspace_id=$1 AND kind='payment' AND provider_reference=$2
               FOR UPDATE`,
              [workspaceId, paymentReference],
            );
            if (!payment.rowCount) throw new Error("Refund event has no recorded source payment.");
            await client.query(
              `INSERT INTO billing_records_phase8
                 (workspace_id, kind, amount_minor, currency, status, provider_reference,
                  provider_event_id, refund_minor, idempotency_key, metadata)
               VALUES ($1,'refund',$2,COALESCE(NULLIF($3,''),'INR'),$7,$4,$5,$2,$5,$6::jsonb)
               ON CONFLICT (workspace_id, provider_reference) WHERE provider_reference IS NOT NULL
               DO UPDATE SET
                 status=CASE WHEN billing_records_phase8.status='completed'
                             THEN 'completed' ELSE EXCLUDED.status END,
                 provider_event_id=EXCLUDED.provider_event_id,
                 amount_minor=EXCLUDED.amount_minor,
                 refund_minor=EXCLUDED.refund_minor,
                 metadata=CASE WHEN billing_records_phase8.status='completed'
                               THEN billing_records_phase8.metadata ELSE EXCLUDED.metadata END,
                 updated_at=now()`,
              [
                workspaceId,
                Number(refund.amount) || 0,
                typeof refund.currency === "string" ? refund.currency : "INR",
                String(refund.id),
                eventId,
                JSON.stringify({
                  source: "razorpay_webhook",
                  eventType,
                  sourcePaymentId: paymentReference,
                  sourcePaymentRecordId: String(payment.rows[0].id),
                }),
                eventType === "refund.processed" ? "completed" : "pending",
              ],
            );
          }
        }

        await client.query(
          `UPDATE billing_webhook_events
           SET processed=true, processed_at=now(), workspace_id=$2
           WHERE id=$1`,
          [inserted.rows[0].id, workspaceId],
        );
      });
      sendJson(response, 200, { received: true });
    } catch (error) {
      console.error("Razorpay billing webhook failed:", error.code || error.message);
      sendJson(response, 503, { error: "Billing webhook could not be processed." });
    }
    return;
  }

  if (await handlePublicWidgetRequest(request, response, pathname, search)) return;
  if (pathname.startsWith("/api/auth/")) {
    await handleAuthProxy(request, response, pathname, search);
    return;
  }

  if (pathname === "/api/session" && request.method === "GET") {
    try {
      const session = await getUserSession(request);
      if (!session) {
        sendJson(response, 200, { authenticated: false });
        return;
      }
      if (!pool) {
        sendJson(response, 200, { authenticated: true, user: session.user, workspaces: [], activeWorkspaceId: null });
        return;
      }
      const workspaces = await pool.query(
        `SELECT w.id, w.name, w.slug, w.status, m.role,
                (p.business_name IS NOT NULL AND btrim(p.business_name) <> '') AS has_business_profile
         FROM business_workspaces w
         JOIN workspace_memberships m ON m.workspace_id = w.id
         LEFT JOIN business_profiles p ON p.workspace_id = w.id
         WHERE m.user_id = $1
           AND m.status = 'active'
           AND w.status = 'active'
         ORDER BY w.created_at, w.id`,
        [session.user.id],
      );
      const active = await resolveActiveWorkspace(pool, session.user.id);
      sendJson(response, 200, {
        authenticated: true,
        user: session.user,
        workspaces: workspaces.rows,
        activeWorkspaceId: active?.workspaceId || null,
      });
    } catch (error) {
      console.error("Session lookup failed:", error.message);
      sendJson(response, 503, {
        error: error.message === "Neon Auth is not configured."
          ? error.message
          : isMissingDatabaseSchema(error)
            ? "Database schema is incomplete. Apply the portal migrations before signing in."
            : "Could not verify the current session.",
      });
    }
    return;
  }

  if (pathname === "/api/workspaces/active" && ["GET", "PUT"].includes(request.method)) {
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
        sendJson(response, 401, { error: "Sign in to select a workspace." });
        return;
      }
      if (request.method === "GET") {
        const active = await resolveActiveWorkspace(pool, session.user.id);
        sendJson(response, 200, { activeWorkspaceId: active?.workspaceId || null });
        return;
      }
      const body = await readJson(request);
      const workspaceId = body.workspaceId;
      const active = await resolveActiveWorkspace(pool, session.user.id, workspaceId);
      if (!active) {
        sendJson(response, 403, { error: "You do not have access to this workspace." });
        return;
      }
      await pool.query(
        `INSERT INTO account_active_workspaces (user_id, workspace_id)
         VALUES ($1, $2)
         ON CONFLICT (user_id) DO UPDATE
           SET workspace_id = EXCLUDED.workspace_id, updated_at = now()`,
        [session.user.id, active.workspaceId],
      );
      await writeAudit(pool, {
        workspaceId: active.workspaceId,
        actorUserId: session.user.id,
        action: "workspace.switch",
        resource: "business_workspace",
        resourceId: active.workspaceId,
      });
      sendJson(response, 200, { activeWorkspaceId: active.workspaceId });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Active workspace request failed:", error.code || error.message);
      sendJson(response, 503, {
        error: isMissingDatabaseSchema(error)
          ? "Database schema is incomplete. Apply the portal migrations before selecting a business."
          : "Active workspace could not be changed.",
      });
    }
    return;
  }

  if (pathname === "/api/workspaces" && ["GET", "POST"].includes(request.method)) {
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
        sendJson(response, 401, { error: "Sign in to access workspaces." });
        return;
      }
      if (request.method === "GET") {
        const result = await pool.query(
          `SELECT w.id, w.name, w.slug, w.status, w.created_at, w.updated_at,
                  m.role, m.status AS membership_status
           FROM business_workspaces w
           JOIN workspace_memberships m ON m.workspace_id = w.id
           WHERE m.user_id = $1 AND m.status = 'active' AND w.status = 'active'
           ORDER BY w.updated_at DESC`,
          [session.user.id],
        );
        sendJson(response, 200, { workspaces: result.rows });
        return;
      }

      const body = await readJson(request);
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (name.length < 2 || name.length > 160) {
        sendJson(response, 400, { error: "Workspace name must be between 2 and 160 characters." });
        return;
      }
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        let slug = slugifyWorkspaceName(name);
        const existing = await client.query("SELECT 1 FROM business_workspaces WHERE slug = $1", [slug]);
        if (existing.rowCount) slug = `${slug}-${crypto.randomBytes(3).toString("hex")}`;
        const created = await client.query(
          `INSERT INTO business_workspaces (owner_user_id, name, slug)
           VALUES ($1, $2, $3)
           RETURNING id, owner_user_id, name, slug, status, created_at, updated_at`,
          [session.user.id, name, slug],
        );
        const workspace = created.rows[0];
        await client.query(
          `INSERT INTO workspace_memberships (workspace_id, user_id, role)
           VALUES ($1, $2, 'owner')`,
          [workspace.id, session.user.id],
        );
        await client.query(
          `INSERT INTO workspace_onboarding (workspace_id)
           VALUES ($1)`,
          [workspace.id],
        );
        await client.query(
          `INSERT INTO account_active_workspaces (user_id, workspace_id)
           VALUES ($1, $2)
           ON CONFLICT (user_id) DO UPDATE
             SET workspace_id = EXCLUDED.workspace_id, updated_at = now()`,
          [session.user.id, workspace.id],
        );
        await client.query("COMMIT");
        await writeAudit(pool, {
          workspaceId: workspace.id,
          actorUserId: session.user.id,
          action: "workspace.create",
          resource: "business_workspace",
          resourceId: workspace.id,
        });
        sendJson(response, 201, { workspace: { ...workspace, role: "owner" } });
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Workspace request failed:", error.code || error.message);
      sendJson(response, 503, {
        error: isMissingDatabaseSchema(error)
          ? "Database schema is incomplete. Apply the portal migrations before creating a business."
          : "Workspace data could not be loaded or saved.",
      });
    }
    return;
  }

  if (pathname === "/api/public/business-listings" && request.method === "GET") {
    if (!pool) {
      sendJson(response, 503, { error: "Business listings are temporarily unavailable." });
      return;
    }
    const query = new URL(request.url, "http://localhost").searchParams;
    const term = (query.get("q") || "").trim().slice(0, 100);
    if (term.length < 2) {
      sendJson(response, 400, { error: "Enter at least two characters to search business listings." });
      return;
    }
    try {
      const result = await pool.query(
        `SELECT id, slug, name, domain, category, city, location, rating, review_count,
                (claimed OR workspace_id IS NOT NULL) AS claimed, listing_status
         FROM public.companies
         WHERE is_sample = false AND listing_status = 'published'
           AND (name ILIKE $1 OR domain ILIKE $1 OR city ILIKE $1 OR id::text = $2)
         ORDER BY CASE WHEN lower(name) = lower($3) THEN 0 ELSE 1 END, name
         LIMIT 25`,
        [`%${term}%`, term, term],
      );
      sendJson(response, 200, { businesses: result.rows });
    } catch (error) {
      console.error("Business listing search failed:", error.code || error.message);
      sendJson(response, 503, { error: "Business listings could not be searched." });
    }
    return;
  }

  if (pathname === "/api/public/cms" && request.method === "GET") {
    if (!pool) {
      sendJson(response, 503, { error: "Published help content is temporarily unavailable." });
      return;
    }
    try {
      const result = await pool.query(
        `SELECT published.item AS snapshot
         FROM public.platform_admin_cms_content content
         CROSS JOIN LATERAL (
           SELECT CASE
             WHEN content.scheduled_snapshot IS NOT NULL AND content.scheduled_at <= now()
               THEN content.scheduled_snapshot
             ELSE content.published_snapshot
           END AS item
         ) published
         WHERE (content.published_snapshot IS NOT NULL
             AND (content.published_snapshot->>'scheduled_at' IS NULL
               OR NULLIF(content.published_snapshot->>'scheduled_at', '')::timestamptz <= now()))
           OR (content.scheduled_snapshot IS NOT NULL
             AND NULLIF(content.scheduled_snapshot->>'scheduled_at', '')::timestamptz <= now())
         ORDER BY COALESCE(
           NULLIF(content.scheduled_snapshot->>'sort_order', '')::integer,
           NULLIF(content.published_snapshot->>'sort_order', '')::integer, 0
         ), content.id
         LIMIT 500`,
      );
      const now = Date.now();
      const items = result.rows.map((row) => row.snapshot).filter((item) =>
        item && item.visible === true && (item.audience === "business" || item.audience === "all") &&
        ["published", "scheduled"].includes(item.status) &&
        (!item.effective_at || new Date(item.effective_at).getTime() <= now) &&
        (!item.expires_at || new Date(item.expires_at).getTime() > now) &&
        (item.content_kind !== "policy" || Number(item.approved_revision) === Number(item.revision_number)));
      const navigation = await pool.query(
        `SELECT COALESCE(published_snapshot, jsonb_build_object(
           'location', location, 'audience', audience, 'label', label,
           'href', href, 'group_label', group_label, 'sort_order', sort_order,
           'visible', visible, 'status', status
         )) AS link
         FROM public.platform_admin_cms_navigation_links
         WHERE published_snapshot IS NOT NULL OR status = 'published'
         ORDER BY location, sort_order, id`,
      );
      const links = navigation.rows.map((row) => row.link).filter((link) =>
        link && link.status === "published" && link.visible === true &&
        (link.audience === "business" || link.audience === "all"));
      response.setHeader("Cache-Control", "no-store");
      sendJson(response, 200, { items, navigation: links });
    } catch (error) {
      console.error("Business CMS read failed:", error.code || error.message);
      sendJson(response, 503, { error: "Published help content could not be loaded." });
    }
    return;
  }
  if (pathname === "/api/public/cms/feedback" && request.method === "POST") {
    if (!pool) {
      sendJson(response, 503, { error: "Helpfulness feedback is temporarily unavailable." });
      return;
    }
    if (!isSameOriginMutation(request)) {
      sendJson(response, 403, { error: "Cross-origin request rejected." });
      return;
    }
    try {
      const body = await readJson(request);
      const contentId = typeof body.contentId === "string" && /^\d+$/.test(body.contentId)
        ? body.contentId
        : "";
      if (!contentId || typeof body.helpful !== "boolean") {
        sendJson(response, 400, { error: "Provide a valid article and helpfulness response." });
        return;
      }
      const result = await pool.query(
        `INSERT INTO public.platform_admin_cms_feedback (content_id, helpful)
         SELECT content.id, $2
         FROM public.platform_admin_cms_content content
         CROSS JOIN LATERAL (
           SELECT CASE
             WHEN content.scheduled_snapshot IS NOT NULL AND content.scheduled_at <= now()
               THEN content.scheduled_snapshot
             ELSE content.published_snapshot
           END AS item
         ) published
         WHERE content.id = $1
           AND content.content_kind = 'help_article'
           AND published.item IS NOT NULL
           AND published.item->>'status' IN ('published', 'scheduled')
           AND published.item->>'visible' = 'true'
           AND published.item->>'audience' IN ('business', 'all')
           AND (published.item->>'effective_at' IS NULL OR (published.item->>'effective_at')::timestamptz <= now())
           AND (published.item->>'expires_at' IS NULL OR (published.item->>'expires_at')::timestamptz > now())
         RETURNING id`,
        [contentId, body.helpful],
      );
      if (!result.rowCount) {
        sendJson(response, 404, { error: "This published business help article was not found." });
        return;
      }
      sendJson(response, 201, { saved: true });
    } catch (error) {
      console.error("Business CMS feedback failed:", error.code || error.message);
      sendJson(response, 503, { error: "Helpfulness feedback could not be saved." });
    }
    return;
  }

  const evidenceUploadMatch = pathname.match(/^\/api\/business\/evidence\/([^/]+)(?:\/complete)?$/);
  if (pathname === "/api/business/evidence/status" && request.method === "GET") {
    let ready = false;
    try {
      await checkR2Buckets();
      const scannerReady = await pingClamAv();
      ready = process.env.VERITY_EVIDENCE_STORAGE_READY === "true" && scannerReady;
    } catch (error) {
      console.error("Evidence storage health check failed:", error.code || error.message);
    }
    sendJson(response, 200, { ready });
    return;
  }
  if (pathname === "/api/business/evidence/upload-url" && request.method === "POST") {
    if (!pool) {
      sendJson(response, 503, { error: "Secure evidence uploads are unavailable." });
      return;
    }
    if (!isSameOriginMutation(request)) {
      sendJson(response, 403, { error: "Cross-origin request rejected." });
      return;
    }
    try {
      const session = await getUserSession(request);
      if (!session) {
        sendJson(response, 401, { error: "Sign in to upload business evidence." });
        return;
      }
      if (process.env.VERITY_EVIDENCE_STORAGE_READY !== "true") {
        sendJson(response, 503, { error: "Secure evidence storage has not passed its deployment health check." });
        return;
      }
      await checkR2Buckets();
      if (!(await pingClamAv())) {
        sendJson(response, 503, { error: "The malware scanner is unavailable. No evidence upload was accepted." });
        return;
      }
      assertEvidenceStorageEnabled();
      const body = await readJson(request);
      const kind = [
        "business_claim", "business_verification", "invoice", "receipt",
      ].includes(body.kind) ? body.kind : "";
      const recordId = typeof body.recordId === "string" || typeof body.recordId === "number"
        ? String(body.recordId)
        : "";
      const mediaType = typeof body.mediaType === "string" ? body.mediaType : "";
      const byteSize = Number(body.byteSize);
      const fileName = sanitizeFileName(body.fileName);
      const retentionDays = Number(process.env.VERITY_EVIDENCE_RETENTION_DAYS);
      if (!kind || !/^\d+$/.test(recordId) ||
          !Number.isInteger(byteSize) || byteSize < 1 || byteSize > 10 * 1024 * 1024 ||
          !["application/pdf", "image/jpeg", "image/png"].includes(mediaType) ||
          !Number.isInteger(retentionDays) || retentionDays < 1 || retentionDays > 3650) {
        sendJson(response, 400, { error: "Provide a valid evidence type, request, file, and configured retention policy." });
        return;
      }
      const workspaceId = new URL(request.url, "http://localhost").searchParams.get("workspaceId") || "";
      if (!/^\d+$/.test(workspaceId) ||
          !(await requireWorkspacePermission(pool, session.user.id, workspaceId, "workspace.manage"))) {
        sendJson(response, 403, { error: "An authorized business workspace administrator is required." });
        return;
      }
      const record = kind === "business_claim"
        ? await pool.query(
            `SELECT id FROM public.business_claims
             WHERE id = $1 AND workspace_id = $2 AND requester_user_id = $3
               AND status IN ('submitted', 'under_review', 'resubmitted', 'information_requested', 'disputed')`,
            [recordId, workspaceId, session.user.id],
          )
        : kind === "business_verification"
          ? await pool.query(
            `SELECT id FROM public.business_verifications
             WHERE id = $1 AND workspace_id = $2
               AND status IN ('submitted', 'under_review', 'resubmitted', 'information_requested')`,
            [recordId, workspaceId],
          )
          : await pool.query(
            `SELECT id FROM public.billing_records_phase8
             WHERE id = $1 AND workspace_id = $2`,
            [recordId, workspaceId],
          );
      if (!record.rowCount) {
        sendJson(response, 404, { error: "The active business request was not found." });
        return;
      }
      const id = crypto.randomUUID();
      const stagingKey = `staging/business/${id}`;
      const linkColumn = kind === "business_claim" ? "business_claim_id"
        : kind === "business_verification" ? "business_verification_id" : "billing_record_id";
      const inserted = await pool.query(
        `INSERT INTO public.platform_evidence_objects
           (id, evidence_kind, workspace_id, ${linkColumn}, staging_key,
            upload_url_expires_at, file_name, media_type, byte_size, created_by)
         VALUES ($1, $2, $3, $4, $5, now() + interval '60 seconds', $6, $7, $8, $9)
         RETURNING id`,
        [id, kind, workspaceId, recordId, stagingKey, fileName, mediaType, byteSize, session.user.id],
      );
      const uploadUrl = await signStagedUpload(stagingKey, mediaType, byteSize);
      await pool.query(
        `INSERT INTO public.platform_evidence_access_logs
           (evidence_id, actor_kind, actor_user_id, action, outcome)
         VALUES ($1, 'business', $2, 'upload', 'success')`,
        [inserted.rows[0].id, session.user.id],
      );
      sendJson(response, 201, {
        evidenceId: inserted.rows[0].id,
        uploadUrl,
        expiresIn: 60,
        requiredHeaders: { "Content-Type": mediaType },
      });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Business evidence upload initialization failed:", error.code || error.message);
      sendJson(response, 503, { error: "Secure evidence upload could not be initialized." });
    }
    return;
  }
  if (evidenceUploadMatch && evidenceUploadMatch[0].endsWith("/complete") && request.method === "POST") {
    if (!pool) {
      sendJson(response, 503, { error: "Secure evidence uploads are unavailable." });
      return;
    }
    if (!isSameOriginMutation(request)) {
      sendJson(response, 403, { error: "Cross-origin request rejected." });
      return;
    }
    const evidenceId = evidenceUploadMatch[1];
    if (!/^[0-9a-f-]{36}$/i.test(evidenceId)) {
      sendJson(response, 400, { error: "Invalid evidence identifier." });
      return;
    }
    let evidence;
    let session;
    let promotedKey;
    try {
      session = await getUserSession(request);
      if (!session) {
        sendJson(response, 401, { error: "Sign in to complete this evidence upload." });
        return;
      }
      if (process.env.VERITY_EVIDENCE_STORAGE_READY !== "true") {
        sendJson(response, 503, { error: "Secure evidence storage has not passed its deployment health check." });
        return;
      }
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await client.query(
          `SELECT id, workspace_id, staging_key, file_name, media_type, byte_size,
                  storage_status, created_by
           FROM public.platform_evidence_objects
           WHERE id = $1 FOR UPDATE`,
          [evidenceId],
        );
        evidence = result.rows[0];
        if (!evidence || evidence.created_by !== session.user.id ||
            !(await requireWorkspacePermission(pool, session.user.id, String(evidence.workspace_id), "workspace.manage"))) {
          await client.query("ROLLBACK");
          sendJson(response, 404, { error: "Evidence upload not found." });
          return;
        }
        if (evidence.storage_status !== "awaiting_upload" || !evidence.staging_key) {
          await client.query("ROLLBACK");
          sendJson(response, 409, { error: "This evidence upload is no longer awaiting completion." });
          return;
        }
        await client.query(
          `UPDATE public.platform_evidence_objects
           SET storage_status = 'scanning', updated_at = now() WHERE id = $1`,
          [evidenceId],
        );
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
      const initialMetadata = await getObjectMetadata(evidence.staging_key);
      if (!Number.isInteger(initialMetadata.contentLength) || initialMetadata.contentLength < 1 ||
          initialMetadata.contentLength > 10 * 1024 * 1024 ||
          initialMetadata.contentType !== evidence.media_type) {
        throw new Error("Uploaded file metadata is invalid.");
      }
      const content = await readPrivateObject(evidence.staging_key, 10 * 1024 * 1024);
      validatePrivateEvidence(content, evidence.media_type);
      const scan = await scanBuffer(content);
      const finalMetadata = await getObjectMetadata(evidence.staging_key);
      if (initialMetadata.etag !== finalMetadata.etag || !scan.clean) {
        await pool.query(
          `UPDATE public.platform_evidence_objects
           SET scan_status = $2, storage_status = 'rejected', scanned_at = now(), updated_at = now()
           WHERE id = $1`,
          [evidenceId, scan.clean ? "error" : "infected"],
        );
        await pool.query(
          `INSERT INTO public.platform_evidence_access_logs
             (evidence_id, actor_kind, actor_user_id, action, outcome, reason)
           VALUES ($1, 'business', $2, 'scan_rejected', 'denied', $3)`,
          [evidenceId, session.user.id, scan.clean ? "The staged object changed during scanning." : "Malware was detected."],
        );
        sendJson(response, 422, { error: "Evidence was rejected because it changed during scanning or failed the malware scan." });
        return;
      }
      const hash = crypto.createHash("sha256").update(content).digest("hex");
      promotedKey = `evidence/business/${evidenceId}`;
      await promoteStagedObject(evidence.staging_key, promotedKey, false);
      const promoted = await readPrivateObject(promotedKey, 10 * 1024 * 1024);
      if (crypto.createHash("sha256").update(promoted).digest("hex") !== hash) {
        await deletePrivateObject(promotedKey);
        promotedKey = undefined;
        throw new Error("The promoted evidence object did not match the scanned file.");
      }
      const retentionDays = Number(process.env.VERITY_EVIDENCE_RETENTION_DAYS);
      const finalizationClient = await pool.connect();
      try {
        await finalizationClient.query("BEGIN");
        const updated = await finalizationClient.query(
          `UPDATE public.platform_evidence_objects
           SET object_key = $2, staging_key = NULL, upload_url_expires_at = NULL,
               byte_size = $3, sha256 = $4, scan_status = 'clean',
               storage_status = 'available',
               retention_expires_at = now() + ($5::int * interval '1 day'),
               scanned_at = now(), updated_at = now()
           WHERE id = $1 AND storage_status = 'scanning'`,
          [evidenceId, promotedKey, promoted.length, hash, retentionDays],
        );
        if (updated.rowCount !== 1) throw new Error("The evidence record changed before finalization.");
        await finalizationClient.query(
          `INSERT INTO public.platform_evidence_access_logs
             (evidence_id, actor_kind, actor_user_id, action, outcome)
           VALUES ($1, 'business', $2, 'scan_clean', 'success')`,
          [evidenceId, session.user.id],
        );
        await finalizationClient.query("COMMIT");
      } catch (error) {
        await finalizationClient.query("ROLLBACK");
        throw error;
      } finally {
        finalizationClient.release();
      }
      await deletePrivateObject(evidence.staging_key).catch((cleanupError) => {
        console.error("Scanned staging object cleanup failed; configured R2 lifecycle will remove it:", cleanupError.code || cleanupError.message);
      });
      sendJson(response, 200, { uploaded: true, evidenceId });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      if (evidence) {
        if (promotedKey) {
          await deletePrivateObject(promotedKey).catch((cleanupError) => {
            console.error("Failed evidence promotion cleanup failed:", cleanupError.code || cleanupError.message);
          });
        }
        await pool.query(
          `UPDATE public.platform_evidence_objects
           SET storage_status = 'rejected', scan_status = 'error', updated_at = now()
           WHERE id = $1 AND storage_status = 'scanning'`,
          [evidenceId],
        ).catch((cleanupError) => {
          console.error("Evidence failure state could not be recorded:", cleanupError.code || cleanupError.message);
        });
        await pool.query(
          `INSERT INTO public.platform_evidence_access_logs
             (evidence_id, actor_kind, actor_user_id, action, outcome, reason)
           VALUES ($1, 'business', $2, 'scan_rejected', 'failure', 'Upload validation or scanning failed.')`,
          [evidenceId, session?.user?.id || null],
        ).catch((logError) => {
          console.error("Evidence failure audit could not be recorded:", logError.code || logError.message);
        });
      }
      console.error("Business evidence completion failed:", error.code || error.message);
      sendJson(response, 422, { error: "The evidence upload failed validation or scanning." });
    }
    return;
  }

  if (pathname === "/api/business/claims" && ["GET", "POST"].includes(request.method)) {
    if (!pool) {
      sendJson(response, 503, { error: "Business claims are temporarily unavailable." });
      return;
    }
    if (request.method !== "GET" && !isSameOriginMutation(request)) {
      sendJson(response, 403, { error: "Cross-origin request rejected." });
      return;
    }
    try {
      const session = await getUserSession(request);
      if (!session) {
        sendJson(response, 401, { error: "Sign in to submit a business claim." });
        return;
      }
      if (request.method === "GET") {
        const companyId = new URL(request.url, "http://localhost").searchParams.get("companyId") || "";
        if (!/^\d+$/.test(companyId)) {
          sendJson(response, 400, { error: "A business identifier is required." });
          return;
        }
        const active = await resolveActiveWorkspace(pool, session.user.id);
        if (!active) {
          sendJson(response, 403, { error: "Select an active business workspace to view ownership claims." });
          return;
        }
        const claim = await pool.query(
          `SELECT id, status, information_requested, decision_reason, created_at, updated_at
           FROM public.business_claims
           WHERE company_id = $1 AND workspace_id = $2
           ORDER BY created_at DESC LIMIT 1`,
          [companyId, active.workspaceId],
        );
        sendJson(response, 200, { claim: claim.rows[0] || null });
        return;
      }
      const body = await readJson(request);
      const companyId = typeof body.companyId === "string" || typeof body.companyId === "number"
        ? String(body.companyId)
        : "";
      const workspaceId = typeof body.workspaceId === "string" || typeof body.workspaceId === "number"
        ? String(body.workspaceId)
        : "";
      const relationship = typeof body.businessRelationship === "string"
        ? body.businessRelationship.trim()
        : "";
      if (!/^\d+$/.test(companyId) || !/^\d+$/.test(workspaceId) ||
          relationship.length < 3 || relationship.length > 300) {
        sendJson(response, 400, { error: "Select a business and describe your relationship to it." });
        return;
      }
      const workspace = await requireWorkspaceAccess(pool, session.user.id, workspaceId, ["owner", "admin"]);
      if (!workspace) {
        sendJson(response, 403, { error: "An active business owner or administrator must submit the claim." });
        return;
      }
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const company = await client.query(
          `SELECT id, slug, name, claimed, workspace_id FROM public.companies
           WHERE id = $1 AND is_sample = false AND listing_status = 'published'
           FOR UPDATE`,
          [companyId],
        );
        if (!company.rowCount) {
          await client.query("ROLLBACK");
          sendJson(response, 404, { error: "The public business listing was not found." });
          return;
        }
        if (company.rows[0].claimed || company.rows[0].workspace_id) {
          await client.query("ROLLBACK");
          sendJson(response, 409, { error: "This business listing is already claimed." });
          return;
        }
        const duplicate = await client.query(
          `SELECT id FROM public.business_claims
           WHERE company_id = $1 AND requester_user_id = $2
             AND status IN ('submitted', 'under_review', 'resubmitted', 'information_requested', 'disputed')`,
          [companyId, session.user.id],
        );
        if (duplicate.rowCount) {
          await client.query("ROLLBACK");
          sendJson(response, 409, { error: "You already have an open claim for this business." });
          return;
        }
        const inserted = await client.query(
          `INSERT INTO public.business_claims
             (workspace_id, requester_user_id, listing_name, listing_reference,
              company_id, claimant_name, claimant_email, business_relationship, status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'submitted')
           RETURNING id, status, created_at`,
          [
            workspaceId, session.user.id, company.rows[0].name, company.rows[0].slug,
            companyId, String(session.user.name || "").slice(0, 160),
            String(session.user.email || "").slice(0, 254).toLowerCase(), relationship,
          ],
        );
        await client.query(
          `INSERT INTO public.business_claim_history
             (claim_id, actor_user_id, event_type, from_status, to_status, reason)
           VALUES ($1, $2, 'submitted', NULL, 'submitted', $3)`,
          [inserted.rows[0].id, session.user.id, "Business owner submitted an ownership claim."],
        );
        await writeAudit(client, {
          workspaceId,
          actorUserId: session.user.id,
          action: "business.claim.submit",
          resource: "business_claim",
          resourceId: inserted.rows[0].id,
          metadata: { companyId: Number(companyId) },
        });
        await client.query("COMMIT");
        sendJson(response, 201, { claim: inserted.rows[0] });
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Business claim submission failed:", error.code || error.message);
      sendJson(response, 503, { error: "Business claim could not be submitted." });
    }
    return;
  }

  const claimResubmissionMatch = pathname.match(/^\/api\/business\/claims\/(\d+)$/);
  if (claimResubmissionMatch && request.method === "PATCH") {
    if (!pool) {
      sendJson(response, 503, { error: "Business claims are temporarily unavailable." });
      return;
    }
    if (!isSameOriginMutation(request)) {
      sendJson(response, 403, { error: "Cross-origin request rejected." });
      return;
    }
    try {
      const session = await getUserSession(request);
      if (!session) {
        sendJson(response, 401, { error: "Sign in to update a business claim." });
        return;
      }
      const body = await readJson(request);
      const workspaceId = typeof body.workspaceId === "string" || typeof body.workspaceId === "number"
        ? String(body.workspaceId)
        : "";
      const relationship = typeof body.businessRelationship === "string"
        ? body.businessRelationship.trim()
        : "";
      if (!/^\d+$/.test(workspaceId) || relationship.length < 3 || relationship.length > 300) {
        sendJson(response, 400, { error: "Provide a valid workspace and business relationship." });
        return;
      }
      const workspace = await requireWorkspaceAccess(pool, session.user.id, workspaceId, ["owner", "admin"]);
      if (!workspace) {
        sendJson(response, 403, { error: "An active business owner or administrator must update this claim." });
        return;
      }
      const claim = await withDatabaseTransaction(pool, async (client) => {
        const current = await client.query(
          `SELECT id, status FROM public.business_claims
           WHERE id = $1 AND workspace_id = $2 FOR UPDATE`,
          [claimResubmissionMatch[1], workspaceId],
        );
        if (!current.rowCount || current.rows[0].status !== "information_requested") {
          throw Object.assign(new Error("This claim is not awaiting additional information."), { status: 409 });
        }
        const updated = await client.query(
          `UPDATE public.business_claims
           SET status = 'resubmitted', business_relationship = $1,
               information_requested = NULL, updated_at = now()
           WHERE id = $2 RETURNING id, status, updated_at`,
          [relationship, claimResubmissionMatch[1]],
        );
        await client.query(
          `INSERT INTO public.business_claim_history
             (claim_id, actor_user_id, event_type, from_status, to_status, reason)
           VALUES ($1, $2, 'resubmitted', 'information_requested', 'resubmitted', $3)`,
          [claimResubmissionMatch[1], session.user.id, "Claimant supplied requested information."],
        );
        await writeAudit(client, {
          workspaceId,
          actorUserId: session.user.id,
          action: "business.claim.resubmit",
          resource: "business_claim",
          resourceId: claimResubmissionMatch[1],
        });
        return updated.rows[0];
      });
      sendJson(response, 200, { claim });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Business claim update failed:", error.code || error.message);
      sendJson(response, 503, { error: "Business claim could not be updated." });
    }
    return;
  }

  const verificationAppealMatch = pathname.match(
    /^\/api\/workspaces\/(\d+)\/business-verifications\/(\d+)\/appeal$/,
  );
  if (verificationAppealMatch && ["POST", "PATCH"].includes(request.method)) {
    if (!pool) {
      sendJson(response, 503, { error: "Business verification appeals are temporarily unavailable." });
      return;
    }
    if (!isSameOriginMutation(request)) {
      sendJson(response, 403, { error: "Cross-origin request rejected." });
      return;
    }
    try {
      const session = await getUserSession(request);
      if (!session) {
        sendJson(response, 401, { error: "Sign in to submit a verification appeal." });
        return;
      }
      const [, workspaceId, verificationId] = verificationAppealMatch;
      const permission = await requireWorkspacePermission(
        pool, session.user.id, workspaceId, "workspace.manage",
      );
      if (!permission) {
        sendJson(response, 403, { error: "Only an authorized workspace administrator can submit a verification appeal." });
        return;
      }
      const body = await readJson(request);
      const reason = typeof body.reason === "string" ? body.reason.trim() : "";
      if (reason.length < 10 || reason.length > 2000) {
        sendJson(response, 400, { error: "Provide an appeal reason between 10 and 2,000 characters." });
        return;
      }
      const appeal = await withDatabaseTransaction(pool, async (client) => {
        const verification = await client.query(
          `SELECT id, status FROM public.business_verifications
           WHERE id = $1 AND workspace_id = $2 FOR UPDATE`,
          [verificationId, workspaceId],
        );
        if (!verification.rowCount || verification.rows[0].status !== "rejected") {
          throw Object.assign(new Error("Only a rejected business identity-verification request can be appealed."), { status: 409 });
        }
        if (request.method === "PATCH") {
          const current = await client.query(
            `SELECT id, status FROM public.business_verification_appeals
             WHERE verification_id = $1 AND workspace_id = $2
             ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
            [verificationId, workspaceId],
          );
          if (!current.rowCount || current.rows[0].status !== "awaiting_information") {
            throw Object.assign(new Error("This verification appeal is not awaiting additional information."), { status: 409 });
          }
          const updated = await client.query(
            `UPDATE public.business_verification_appeals
             SET reason = $1, status = 'submitted', updated_at = now()
             WHERE id = $2
             RETURNING id, verification_id, status, reason, created_at, updated_at`,
            [reason, current.rows[0].id],
          );
          await client.query(
            `INSERT INTO public.business_verification_appeal_history
               (appeal_id, actor_user_id, event_type, from_status, to_status, reason)
             VALUES ($1, $2, 'resubmitted', 'awaiting_information', 'submitted', $3)`,
            [current.rows[0].id, session.user.id, reason],
          );
          await writeAudit(client, {
            workspaceId,
            actorUserId: session.user.id,
            action: "business.verification_appeal.resubmit",
            resource: "business_verification_appeal",
            resourceId: current.rows[0].id,
          });
          return updated.rows[0];
        }
        const open = await client.query(
          `SELECT id FROM public.business_verification_appeals
           WHERE verification_id = $1
             AND status IN ('submitted', 'under_review', 'awaiting_information', 'escalated')
           LIMIT 1`,
          [verificationId],
        );
        if (open.rowCount) {
          throw Object.assign(new Error("A verification appeal is already under review."), { status: 409 });
        }
        const inserted = await client.query(
          `INSERT INTO public.business_verification_appeals
             (workspace_id, verification_id, requester_user_id, reason)
           VALUES ($1, $2, $3, $4)
           RETURNING id, verification_id, status, reason, created_at, updated_at`,
          [workspaceId, verificationId, session.user.id, reason],
        );
        await client.query(
          `INSERT INTO public.business_verification_appeal_history
             (appeal_id, actor_user_id, event_type, from_status, to_status, reason)
           VALUES ($1, $2, 'submitted', NULL, 'submitted', $3)`,
          [inserted.rows[0].id, session.user.id, reason],
        );
        await writeAudit(client, {
          workspaceId,
          actorUserId: session.user.id,
          action: "business.verification_appeal.submit",
          resource: "business_verification_appeal",
          resourceId: inserted.rows[0].id,
        });
        return inserted.rows[0];
      });
      sendJson(response, request.method === "POST" ? 201 : 200, { appeal });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Business verification appeal failed:", error.code || error.message);
      sendJson(response, 503, { error: "Business verification appeal could not be processed." });
    }
    return;
  }

  const verificationSubmissionMatch = pathname.match(/^\/api\/workspaces\/(\d+)\/business-verifications(?:\/(\d+))?$/);
  if (verificationSubmissionMatch && ["GET", "POST", "PATCH"].includes(request.method)) {
    if (!pool) {
      sendJson(response, 503, { error: "Business verification is temporarily unavailable." });
      return;
    }
    if (request.method !== "GET" && !isSameOriginMutation(request)) {
      sendJson(response, 403, { error: "Cross-origin request rejected." });
      return;
    }
    try {
      const session = await getUserSession(request);
      if (!session) {
        sendJson(response, 401, { error: "Sign in to submit business verification." });
        return;
      }
      const workspaceId = verificationSubmissionMatch[1];
      if (request.method === "GET") {
        const workspace = await requireWorkspaceAccess(pool, session.user.id, workspaceId);
        if (!workspace) {
          sendJson(response, 403, { error: "You do not have access to this active workspace." });
          return;
        }
        const verifications = await pool.query(
          `SELECT verification.id, verification.method, verification.status,
                  verification.rejection_reason, verification.decision_reason,
                  verification.information_requested, verification.created_at,
                  verification.updated_at, verification.reviewed_at, verification.expires_at,
                  appeal.id AS appeal_id, appeal.status AS appeal_status,
                  appeal.reason AS appeal_reason, appeal.decision_reason AS appeal_decision_reason,
                  appeal.created_at AS appeal_created_at, appeal.updated_at AS appeal_updated_at
           FROM public.business_verifications verification
           LEFT JOIN LATERAL (
             SELECT id, status, reason, decision_reason, created_at, updated_at
             FROM public.business_verification_appeals
             WHERE workspace_id = verification.workspace_id
               AND verification_id = verification.id
             ORDER BY created_at DESC LIMIT 1
           ) appeal ON true
           WHERE verification.workspace_id = $1
           ORDER BY verification.created_at DESC LIMIT 50`,
          [workspaceId],
        );
        sendJson(response, 200, { verifications: verifications.rows });
        return;
      }
      const permission = await requireWorkspacePermission(
        pool, session.user.id, workspaceId, "workspace.manage",
      );
      if (!permission) {
        sendJson(response, 403, { error: "Only an authorized workspace administrator can submit verification." });
        return;
      }
      if (request.method === "PATCH") {
        const body = await readJson(request);
        const reference = typeof body.reference === "string" ? body.reference.trim() : "";
        if (!verificationSubmissionMatch[2] || reference.length < 3 || reference.length > 254) {
          sendJson(response, 400, { error: "Provide a valid verification request and updated email or domain." });
          return;
        }
        const updated = await withDatabaseTransaction(pool, async (client) => {
          const current = await client.query(
            `SELECT id, method, status FROM public.business_verifications
             WHERE id = $1 AND workspace_id = $2 FOR UPDATE`,
            [verificationSubmissionMatch[2], workspaceId],
          );
          if (!current.rowCount || current.rows[0].status !== "information_requested") {
            throw Object.assign(new Error("This verification request is not awaiting more information."), { status: 409 });
          }
          const method = current.rows[0].method;
          if (method === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reference)) {
            throw Object.assign(new Error("Provide a valid business email address."), { status: 400 });
          }
          if (method === "domain" && !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i.test(reference)) {
            throw Object.assign(new Error("Provide a valid business website domain."), { status: 400 });
          }
          const result = await client.query(
            `UPDATE public.business_verifications
             SET status = 'resubmitted', payload = jsonb_set(payload, '{reference}', to_jsonb($1::text)),
                 information_requested = NULL, updated_at = now()
             WHERE id = $2 RETURNING id, method, status, updated_at`,
            [reference.toLowerCase(), verificationSubmissionMatch[2]],
          );
          await client.query(
            `INSERT INTO public.business_verification_history
               (verification_id, actor_user_id, event_type, from_status, to_status, reason)
             VALUES ($1, $2, 'resubmitted', 'information_requested', 'resubmitted', $3)`,
            [verificationSubmissionMatch[2], session.user.id, "Business updated requested verification details."],
          );
          await writeAudit(client, {
            workspaceId,
            actorUserId: session.user.id,
            action: "business.verification.resubmit",
            resource: "business_verification",
            resourceId: verificationSubmissionMatch[2],
            metadata: { method },
          });
          return result.rows[0];
        });
        sendJson(response, 200, { verification: updated });
        return;
      }
      if (verificationSubmissionMatch[2]) {
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }
      const body = await readJson(request);
      const method = typeof body.method === "string" ? body.method : "";
      const reference = typeof body.reference === "string" ? body.reference.trim() : "";
      if (!["email", "domain", "document", "gstin"].includes(method)) {
        sendJson(response, 400, { error: "Choose an available business identity verification method." });
        return;
      }
      if (reference.length < 3 || reference.length > 254) {
        sendJson(response, 400, { error: "Provide a valid verification reference." });
        return;
      }
      if (method === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reference)) {
        sendJson(response, 400, { error: "Provide a valid business email address." });
        return;
      }
      if (method === "domain" && !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i.test(reference)) {
        sendJson(response, 400, { error: "Provide a valid business website domain." });
        return;
      }
      if (method === "gstin" && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/i.test(reference)) {
        sendJson(response, 400, { error: "Provide a GSTIN in the expected 15-character format. No external GST check is performed." });
        return;
      }
      const created = await withDatabaseTransaction(pool, async (client) => {
        await client.query(
          `SELECT id FROM public.business_workspaces WHERE id = $1 FOR UPDATE`,
          [workspaceId],
        );
        const pending = await client.query(
          `SELECT id FROM public.business_verifications
           WHERE workspace_id = $1 AND method = $2
             AND status IN ('pending', 'submitted', 'under_review', 'information_requested', 'resubmitted')
           LIMIT 1`,
          [workspaceId, method],
        );
        if (pending.rowCount) {
          throw Object.assign(new Error("A request for this verification method is already being reviewed."), { status: 409 });
        }
        const inserted = await client.query(
          `INSERT INTO public.business_verifications (workspace_id, method, status, payload)
           VALUES ($1, $2, 'submitted', $3::jsonb)
           RETURNING id, method, status, created_at`,
          [workspaceId, method, JSON.stringify({ reference: reference.toLowerCase() })],
        );
        await client.query(
          `INSERT INTO public.business_verification_history
             (verification_id, actor_user_id, event_type, from_status, to_status, reason)
           VALUES ($1, $2, 'submitted', NULL, 'submitted', $3)`,
          [inserted.rows[0].id, session.user.id, "Business submitted an identity verification request."],
        );
        await writeAudit(client, {
          workspaceId,
          actorUserId: session.user.id,
          action: "business.verification.submit",
          resource: "business_verification",
          resourceId: inserted.rows[0].id,
          metadata: { method },
        });
        return inserted.rows[0];
      });
      sendJson(response, 201, {
        verification: created,
        proofVerified: false,
        notice: "This request is pending review. Submitting a request does not verify the business.",
      });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Business verification submission failed:", error.code || error.message);
      sendJson(response, 503, { error: "Business verification request could not be submitted." });
    }
    return;
  }

  const accountAppealMatch = pathname.match(/^\/api\/business\/account-appeals(?:\/(\d+))?$/);
  if (accountAppealMatch && ["GET", "POST", "PATCH"].includes(request.method)) {
    if (!pool) {
      sendJson(response, 503, { error: "Account appeals are temporarily unavailable." });
      return;
    }
    if (request.method !== "GET" && !isSameOriginMutation(request)) {
      sendJson(response, 403, { error: "Cross-origin request rejected." });
      return;
    }
    try {
      const session = await getUserSession(request);
      if (!session) {
        sendJson(response, 401, { error: "Sign in to manage an account appeal." });
        return;
      }
      if (request.method === "GET" && accountAppealMatch[1]) {
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }
      if (request.method === "GET") {
        const appeals = await pool.query(
          `SELECT workspace.id AS workspace_id, workspace.name AS workspace_name,
                  workspace.status AS account_status, appeal.id AS appeal_id,
                  appeal.status AS appeal_status, appeal.reason, appeal.decision_reason,
                  appeal.created_at, appeal.updated_at
           FROM public.business_workspaces workspace
           JOIN public.workspace_memberships membership
             ON membership.workspace_id = workspace.id
           LEFT JOIN LATERAL (
             SELECT id, status, reason, decision_reason, created_at, updated_at
             FROM public.business_account_appeals
             WHERE workspace_id = workspace.id
             ORDER BY created_at DESC LIMIT 1
           ) appeal ON true
           WHERE workspace.owner_user_id = $1
             AND membership.user_id = $1 AND membership.role = 'owner'
             AND membership.status = 'active'
             AND (workspace.status IN ('suspended', 'archived') OR appeal.id IS NOT NULL)
           ORDER BY workspace.updated_at DESC`,
          [session.user.id],
        );
        sendJson(response, 200, { appeals: appeals.rows });
        return;
      }
      if (request.method === "PATCH") {
        const appealId = accountAppealMatch[1];
        if (!appealId) {
          sendJson(response, 404, { error: "Account appeal not found." });
          return;
        }
        const body = await readJson(request);
        const reason = typeof body.reason === "string" ? body.reason.trim() : "";
        if (reason.length < 10 || reason.length > 2000) {
          sendJson(response, 400, { error: "Provide an appeal update between 10 and 2,000 characters." });
          return;
        }
        const appeal = await withDatabaseTransaction(pool, async (client) => {
          const current = await client.query(
            `SELECT appeal.id, appeal.workspace_id, appeal.status
             FROM public.business_account_appeals appeal
             JOIN public.business_workspaces workspace ON workspace.id = appeal.workspace_id
             JOIN public.workspace_memberships membership ON membership.workspace_id = workspace.id
             WHERE appeal.id = $1 AND appeal.requester_user_id = $2
               AND workspace.owner_user_id = $2
               AND membership.user_id = $2 AND membership.role = 'owner'
               AND membership.status = 'active'
             FOR UPDATE OF appeal`,
            [appealId, session.user.id],
          );
          if (!current.rowCount || current.rows[0].status !== "awaiting_information") {
            throw Object.assign(new Error("This account appeal is not awaiting additional information."), { status: 409 });
          }
          const updated = await client.query(
            `UPDATE public.business_account_appeals
             SET reason = $1, status = 'submitted', updated_at = now()
             WHERE id = $2 RETURNING id, status, reason, created_at, updated_at`,
            [reason, appealId],
          );
          await client.query(
            `INSERT INTO public.business_account_appeal_history
               (appeal_id, actor_user_id, event_type, from_status, to_status, reason)
             VALUES ($1, $2, 'resubmitted', 'awaiting_information', 'submitted', $3)`,
            [appealId, session.user.id, reason],
          );
          await client.query(
            `INSERT INTO public.platform_admin_appeal_events
               (appeal_type, appeal_id, actor_user_id, event_type, from_status, to_status, reason)
             VALUES ('business_account', $1, $2, 'resubmitted', 'awaiting_information', 'submitted', $3)`,
            [appealId, session.user.id, reason],
          );
          await writeAudit(client, {
            workspaceId: String(current.rows[0].workspace_id),
            actorUserId: session.user.id,
            action: "business.account_appeal.resubmit",
            resource: "business_account_appeal",
            resourceId: appealId,
          });
          return updated.rows[0];
        });
        sendJson(response, 200, { appeal });
        return;
      }
      if (accountAppealMatch[1]) {
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }
      const body = await readJson(request);
      const workspaceId = typeof body.workspaceId === "string" || typeof body.workspaceId === "number"
        ? String(body.workspaceId)
        : "";
      const reason = typeof body.reason === "string" ? body.reason.trim() : "";
      if (!/^\d+$/.test(workspaceId) || reason.length < 10 || reason.length > 2000) {
        sendJson(response, 400, { error: "Provide an account and an appeal reason between 10 and 2,000 characters." });
        return;
      }
      const appeal = await withDatabaseTransaction(pool, async (client) => {
        const workspace = await client.query(
          `SELECT workspace.id, workspace.status, company.id AS company_id
           FROM public.business_workspaces workspace
           JOIN public.workspace_memberships membership ON membership.workspace_id = workspace.id
           LEFT JOIN LATERAL (
             SELECT id FROM public.companies
             WHERE workspace_id = workspace.id ORDER BY id LIMIT 1
           ) company ON true
           WHERE workspace.id = $1 AND workspace.owner_user_id = $2
             AND membership.user_id = $2 AND membership.role = 'owner'
             AND membership.status = 'active'
             AND workspace.status IN ('suspended', 'archived')
           FOR UPDATE OF workspace`,
          [workspaceId, session.user.id],
        );
        if (!workspace.rowCount) {
          throw Object.assign(new Error("No appealable business account was found."), { status: 404 });
        }
        const open = await client.query(
          `SELECT id FROM public.business_account_appeals
           WHERE workspace_id = $1 AND status IN ('submitted', 'under_review', 'awaiting_information', 'escalated')
           LIMIT 1`,
          [workspaceId],
        );
        if (open.rowCount) {
          throw Object.assign(new Error("An account appeal is already under review."), { status: 409 });
        }
        const originalDecision = workspace.rows[0].company_id
          ? await client.query(
              `SELECT id, actor_user_id, action
               FROM public.platform_admin_audit_logs
               WHERE resource = 'business'
                 AND metadata->>'companyId' = $1
                 AND action IN ('business.account.suspended', 'business.account.archived')
               ORDER BY created_at DESC LIMIT 1`,
              [String(workspace.rows[0].company_id)],
            )
          : { rows: [] };
        const inserted = await client.query(
          `INSERT INTO public.business_account_appeals
             (workspace_id, requester_user_id, reason, status, original_decision_by,
              original_decision_audit_id, original_decision_action)
           VALUES ($1, $2, $3, 'submitted', $4, $5, $6)
           RETURNING id, status, created_at`,
          [
            workspaceId,
            session.user.id,
            reason,
            originalDecision.rows[0]?.actor_user_id ?? null,
            originalDecision.rows[0]?.id ?? null,
            originalDecision.rows[0]?.action ?? null,
          ],
        );
        await client.query(
          `INSERT INTO public.business_account_appeal_history
             (appeal_id, actor_user_id, event_type, from_status, to_status, reason)
           VALUES ($1, $2, 'submitted', NULL, 'submitted', $3)`,
          [inserted.rows[0].id, session.user.id, reason],
        );
        await client.query(
           `INSERT INTO public.platform_admin_appeal_events
              (appeal_type, appeal_id, actor_user_id, event_type, from_status, to_status, reason)
            VALUES ('business_account', $1, $2, 'submitted', NULL, 'submitted', $3)`,
           [inserted.rows[0].id, session.user.id, reason],
        );
        await writeAudit(client, {
          workspaceId,
          actorUserId: session.user.id,
          action: "business.account_appeal.submit",
          resource: "business_account_appeal",
          resourceId: inserted.rows[0].id,
        });
        return inserted.rows[0];
      });
      sendJson(response, 201, { appeal });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Business account appeal failed:", error.code || error.message);
      sendJson(response, 503, { error: "The account appeal could not be processed." });
    }
    return;
  }

  const publicProfileMatch = pathname.match(/^\/api\/public\/profiles\/([a-z0-9-]+)$/i);
  if (publicProfileMatch && request.method === "GET") {
    if (!pool) {
      sendJson(response, 503, { error: "Public profiles are temporarily unavailable." });
      return;
    }
    try {
      const workspace = await pool.query(
        `SELECT w.id, w.slug AS workspace_slug, c.slug AS public_slug, w.name,
                p.description, p.category, p.website, p.address
         FROM business_workspaces w
         JOIN public.companies c
           ON c.workspace_id = w.id AND c.listing_status = 'published' AND c.is_sample = false
         LEFT JOIN business_profiles p ON p.workspace_id = w.id
         WHERE w.status = 'active' AND (w.slug = $1 OR c.slug = $1)
         ORDER BY CASE WHEN c.slug = $1 THEN 0 ELSE 1 END
         LIMIT 1`,
        [publicProfileMatch[1]],
      );
      if (!workspace.rowCount) {
        sendJson(response, 404, { error: "Public business profile not found." });
        return;
      }
      const workspaceId = workspace.rows[0].id;
      const moderationSchema = await pool.query(
        `SELECT count(*) = 5 AS ready
         FROM information_schema.columns
         WHERE table_schema = 'public'
           AND column_name = 'moderation_status'
           AND (table_name, column_name) IN (
             ('business_reviews', 'moderation_status'),
             ('review_responses', 'moderation_status'),
             ('review_media', 'moderation_status'),
             ('business_questions', 'moderation_status'),
             ('business_question_answers', 'moderation_status')
           )`,
      );
      const moderationEnabled = moderationSchema.rows[0]?.ready === true &&
        Boolean((await pool.query("SELECT to_regclass('public.platform_admin_moderation_decisions') IS NOT NULL AS ready")).rows[0]?.ready);
      const [reviews, questions, notices, products, services] = await Promise.all([
        pool.query(
          `SELECT br.id, br.customer_name, br.rating, br.title, br.body, br.category, br.created_at,
                  pv.status AS purchase_verification,
                  pv.verification_method AS purchase_verification_method,
                  rr.body AS business_response, rr.published_at AS response_published_at,
                  COALESCE((
                    SELECT jsonb_agg(jsonb_build_object('url', rm.public_url, 'type', rm.media_type)
                                     ORDER BY rm.created_at)
                    FROM review_media rm
                    WHERE rm.workspace_id = br.workspace_id AND rm.review_id = br.id
                      AND rm.visibility = 'public' AND rm.public_url LIKE 'https://%'
                      ${moderationEnabled ? "AND rm.moderation_status = 'published'" : ""}
                  ), '[]'::jsonb) AS media,
                  COALESCE((
                    SELECT jsonb_agg(jsonb_build_object('body', lu.body, 'createdAt', lu.created_at)
                                     ORDER BY lu.created_at DESC)
                    FROM review_living_updates lu
                    WHERE lu.workspace_id = br.workspace_id AND lu.review_id = br.id
                  ), '[]'::jsonb) AS updates
           FROM business_reviews br
           LEFT JOIN LATERAL (
             SELECT status, verification_method FROM purchase_verifications
             WHERE workspace_id = br.workspace_id AND business_review_id = br.id
             ORDER BY updated_at DESC LIMIT 1
           ) pv ON true
           LEFT JOIN LATERAL (
             SELECT body, published_at FROM review_responses
             WHERE workspace_id = br.workspace_id AND business_review_id = br.id AND status = 'published'
               ${moderationEnabled ? "AND moderation_status = 'published'" : ""}
             ORDER BY published_at DESC, id DESC LIMIT 1
           ) rr ON true
           WHERE br.workspace_id = $1 AND br.status = 'published'
             ${moderationEnabled ? "AND br.moderation_status = 'published'" : ""}
           ORDER BY br.created_at DESC LIMIT 100`,
          [workspaceId],
        ),
        pool.query(
          `SELECT q.id, q.customer_name, q.question, q.created_at,
                  q.product_id, q.service_id, a.body AS answer, a.published_at AS answer_published_at
           FROM business_questions q
           JOIN LATERAL (
             SELECT body, published_at FROM business_question_answers
             WHERE workspace_id = q.workspace_id AND question_id = q.id AND status = 'published'
               ${moderationEnabled ? "AND moderation_status = 'published'" : ""}
             ORDER BY published_at DESC, id DESC LIMIT 1
           ) a ON true
           WHERE q.workspace_id = $1 AND q.status = 'answered'
             ${moderationEnabled ? "AND q.moderation_status = 'published'" : ""}
             AND (q.product_id IS NULL OR EXISTS (
               SELECT 1 FROM business_products product
               WHERE product.workspace_id = q.workspace_id AND product.id = q.product_id
                 AND product.status = 'active' AND product.admin_listing_status = 'approved'
                 AND NOT EXISTS (
                   SELECT 1 FROM platform_admin_catalog_listing_merges merge
                   WHERE merge.status = 'active' AND merge.listing_type = 'product'
                     AND merge.source_workspace_id = product.workspace_id AND merge.source_listing_id = product.id
                 )
             ))
             AND (q.service_id IS NULL OR EXISTS (
               SELECT 1 FROM business_services service
               WHERE service.workspace_id = q.workspace_id AND service.id = q.service_id
                 AND service.status = 'active' AND service.admin_listing_status = 'approved'
                 AND NOT EXISTS (
                   SELECT 1 FROM platform_admin_catalog_listing_merges merge
                   WHERE merge.status = 'active' AND merge.listing_type = 'service'
                     AND merge.source_workspace_id = service.workspace_id AND merge.source_listing_id = service.id
                 )
             ))
           ORDER BY q.created_at DESC LIMIT 100`,
          [workspaceId],
        ),
        moderationEnabled ? pool.query(
          `WITH latest AS (
             SELECT DISTINCT ON (target_type, target_id)
                    target_type, target_id, action, new_status, public_explanation, created_at
             FROM public.platform_admin_moderation_decisions
             WHERE review_source = 'business' AND public_explanation <> ''
             ORDER BY target_type, target_id, created_at DESC, id DESC
           ),
           target_decisions AS (
             SELECT decision.*, item.workspace_id, item.moderation_status AS current_status
             FROM latest decision
             JOIN business_reviews item
               ON decision.target_type = 'review' AND item.id::text = decision.target_id
             UNION ALL
             SELECT decision.*, item.workspace_id, item.moderation_status
             FROM latest decision
             JOIN review_responses item
               ON decision.target_type = 'response' AND item.id::text = decision.target_id
             UNION ALL
             SELECT decision.*, item.workspace_id, item.moderation_status
             FROM latest decision
             JOIN review_media item
               ON decision.target_type = 'media' AND item.id::text = decision.target_id
             UNION ALL
             SELECT decision.*, item.workspace_id, item.moderation_status
             FROM latest decision
             JOIN business_questions item
               ON decision.target_type = 'question' AND item.id::text = decision.target_id
             UNION ALL
             SELECT decision.*, item.workspace_id, item.moderation_status
             FROM latest decision
             JOIN business_question_answers item
               ON decision.target_type = 'answer' AND item.id::text = decision.target_id
           )
           SELECT target_type, new_status, public_explanation AS explanation, created_at
           FROM target_decisions
           WHERE workspace_id = $1
             AND action IN ('restrict', 'remove')
             AND new_status IN ('restricted', 'removed')
             AND current_status = new_status
           ORDER BY created_at DESC`,
          [workspaceId],
        ) : Promise.resolve({ rows: [] }),
        pool.query(
          `SELECT product.id, product.name, product.description, product.brand,
                  product.category, product.model, product.indicative_price, product.currency,
                  product.availability, product.public_slug, product.images,
                  count(review.id)::int AS review_count,
                  round(avg(review.rating)::numeric, 2) AS average_rating
           FROM business_products product
           LEFT JOIN business_reviews review
             ON ((review.workspace_id = product.workspace_id AND review.product_id = product.id)
               OR EXISTS (
                 SELECT 1 FROM platform_admin_catalog_listing_merges merge
                 WHERE merge.status = 'active' AND merge.listing_type = 'product'
                   AND merge.canonical_workspace_id = product.workspace_id
                   AND merge.canonical_listing_id = product.id
                   AND merge.source_workspace_id = review.workspace_id
                   AND merge.source_listing_id = review.product_id
               ))
            AND review.status = 'published'
            AND COALESCE(review.moderation_status, 'published') = 'published'
           WHERE product.workspace_id = $1 AND product.status = 'active'
             AND product.admin_listing_status = 'approved'
             AND NOT EXISTS (
               SELECT 1 FROM platform_admin_catalog_listing_merges merge
               WHERE merge.listing_type = 'product' AND merge.status = 'active'
                 AND merge.source_workspace_id = product.workspace_id
                 AND merge.source_listing_id = product.id
             )
           GROUP BY product.id ORDER BY product.name, product.id`,
          [workspaceId],
        ),
        pool.query(
          `SELECT service.id, service.name, service.description, service.category,
                  service.indicative_price, service.currency, service.public_slug,
                  count(review.id)::int AS review_count,
                  round(avg(review.rating)::numeric, 2) AS average_rating
           FROM business_services service
           LEFT JOIN business_reviews review
             ON ((review.workspace_id = service.workspace_id AND review.service_id = service.id)
               OR EXISTS (
                 SELECT 1 FROM platform_admin_catalog_listing_merges merge
                 WHERE merge.status = 'active' AND merge.listing_type = 'service'
                   AND merge.canonical_workspace_id = service.workspace_id
                   AND merge.canonical_listing_id = service.id
                   AND merge.source_workspace_id = review.workspace_id
                   AND merge.source_listing_id = review.service_id
               ))
            AND review.status = 'published'
            AND COALESCE(review.moderation_status, 'published') = 'published'
           WHERE service.workspace_id = $1 AND service.status = 'active'
             AND service.admin_listing_status = 'approved'
             AND NOT EXISTS (
               SELECT 1 FROM platform_admin_catalog_listing_merges merge
               WHERE merge.listing_type = 'service' AND merge.status = 'active'
                 AND merge.source_workspace_id = service.workspace_id
                 AND merge.source_listing_id = service.id
             )
           GROUP BY service.id ORDER BY service.name, service.id`,
          [workspaceId],
        ),
      ]);
      sendJson(response, 200, {
        profile: {
          slug: workspace.rows[0].public_slug,
          name: workspace.rows[0].name,
          description: workspace.rows[0].description || "",
          category: workspace.rows[0].category || "",
          website: workspace.rows[0].website || "",
          address: workspace.rows[0].address || {},
        },
        reviews: reviews.rows,
        questions: questions.rows,
        moderationNotices: notices.rows,
        products: products.rows.map((product) => ({
          ...product,
          images: Array.isArray(product.images)
            ? product.images.filter((url) => typeof url === "string" && url.startsWith("https://"))
            : [],
        })),
        services: services.rows,
      });
    } catch (error) {
      console.error("Public profile request failed:", error.code || error.message);
      sendJson(response, 503, { error: "Public business profile could not be loaded." });
    }
    return;
  }

  const publicQuestionMatch = pathname.match(/^\/api\/public\/profiles\/([a-z0-9-]+)\/questions$/i);
  if (publicQuestionMatch && request.method === "POST") {
    const now = Date.now();
    const ip = request.socket.remoteAddress || "unknown";
    const recent = (publicQuestionAttempts.get(ip) || []).filter((timestamp) => now - timestamp < 60000);
    if (recent.length >= 5) {
      sendJson(response, 429, { error: "Too many questions submitted. Try again in a minute." });
      return;
    }
    recent.push(now);
    publicQuestionAttempts.set(ip, recent);
    try {
      if (!pool) {
        sendJson(response, 503, { error: "Question submission is temporarily unavailable." });
        return;
      }
      const body = await readJson(request);
      const question = typeof body.question === "string" ? body.question.trim() : "";
      const customerName = typeof body.customerName === "string" ? body.customerName.trim().slice(0, 100) : "";
      if (question.length < 5 || question.length > 5000) {
        sendJson(response, 400, { error: "Question text must be between 5 and 5,000 characters." });
        return;
      }
      const workspace = await pool.query(
        `SELECT w.id
         FROM business_workspaces w
         JOIN public.companies c
           ON c.workspace_id = w.id AND c.listing_status = 'published' AND c.is_sample = false
         WHERE w.status = 'active' AND (w.slug = $1 OR c.slug = $1)
         LIMIT 1`,
        [publicQuestionMatch[1]],
      );
      if (!workspace.rowCount) {
        sendJson(response, 404, { error: "Public business profile not found." });
        return;
      }
      const workspaceId = workspace.rows[0].id;
      const productId = body.productId ? String(body.productId) : "";
      const serviceId = body.serviceId ? String(body.serviceId) : "";
      if (productId && serviceId) {
        sendJson(response, 400, { error: "A question can reference a product or service, not both." });
        return;
      }
      if (productId) {
        const product = await pool.query(
          "SELECT 1 FROM business_products WHERE workspace_id = $1 AND id = $2 AND status = 'active'",
          [workspaceId, productId],
        );
        if (!product.rowCount) {
          sendJson(response, 400, { error: "Product was not found on this profile." });
          return;
        }
      }
      if (serviceId) {
        const service = await pool.query(
          "SELECT 1 FROM business_services WHERE workspace_id = $1 AND id = $2 AND status = 'active'",
          [workspaceId, serviceId],
        );
        if (!service.rowCount) {
          sendJson(response, 400, { error: "Service was not found on this profile." });
          return;
        }
      }
      const created = await pool.query(
        `INSERT INTO business_questions (workspace_id, product_id, service_id, customer_name, question)
         VALUES ($1, NULLIF($2, '')::bigint, NULLIF($3, '')::bigint, $4, $5)
         RETURNING id, created_at`,
        [workspaceId, productId, serviceId, customerName, question],
      );
      await writeWorkspaceNotification(pool, {
        workspaceId, category: "customer_question", title: "New customer question",
        body: question.slice(0, 250),
        href: "/screens/all_reviews.html#questions",
      });
      sendJson(response, 201, { received: true, id: created.rows[0].id });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Public question submission failed:", error.code || error.message);
      sendJson(response, 503, { error: "Question could not be submitted. Please try again." });
    }
    return;
  }

  const workspaceDataMatch = pathname.match(
    /^\/api\/workspaces\/(\d+)\/(dashboard|reviews|profile|settings|competitors|customers)(?:\/(\d+))?$/,
  );
  const reviewManagementMatch = pathname.match(
    /^\/api\/workspaces\/(\d+)\/reviews\/(\d+)\/(notes|tags|state|assignment|media|updates|purchase|disputes)(?:\/(\d+)(?:\/(appeal))?)?$/,
  );
  if (reviewManagementMatch) {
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
        sendJson(response, 401, { error: "Sign in to manage reviews." });
        return;
      }
      const [, workspaceId, reviewId, resource, subresourceId, action] = reviewManagementMatch;
      const workspace = await requireWorkspaceAccess(pool, session.user.id, workspaceId);
      if (!workspace) {
        sendJson(response, 403, { error: "You do not have access to this workspace." });
        return;
      }
      const permission = await requireWorkspacePermission(
        pool,
        session.user.id,
        workspaceId,
        request.method === "GET" ? "records.read" : "records.write",
      );
      if (!permission) {
        sendJson(response, 403, { error: "You do not have permission to manage reviews." });
        return;
      }
      const review = await pool.query(
        "SELECT id, legacy_record_id FROM business_reviews WHERE id = $1 AND workspace_id = $2",
        [reviewId, workspaceId],
      );
      if (!review.rowCount) {
        sendJson(response, 404, { error: "Review not found in this workspace." });
        return;
      }

      if (resource === "notes") {
        if (request.method === "GET") {
          const result = await pool.query(
            `SELECT id, author_user_id, body, created_at
             FROM review_internal_notes WHERE workspace_id = $1 AND review_id = $2
             ORDER BY created_at DESC LIMIT 200`,
            [workspaceId, reviewId],
          );
          sendJson(response, 200, { notes: result.rows });
          return;
        }
        if (request.method !== "POST") {
          sendJson(response, 405, { error: "Method not allowed." });
          return;
        }
        const body = await readJson(request);
        const note = typeof body.body === "string" ? body.body.trim() : "";
        if (!note || note.length > 5000) {
          sendJson(response, 400, { error: "Internal notes must be between 1 and 5,000 characters." });
          return;
        }
        const result = await pool.query(
          `INSERT INTO review_internal_notes (workspace_id, review_id, author_user_id, body)
           VALUES ($1, $2, $3, $4) RETURNING id, author_user_id, body, created_at`,
          [workspaceId, reviewId, session.user.id, note],
        );
        await writeAudit(pool, {
          workspaceId, actorUserId: session.user.id, action: "review.internal_note.create",
          resource: "business_review", resourceId: reviewId,
        });
        sendJson(response, 201, { note: result.rows[0] });
        return;
      }

      if (resource === "tags") {
        if (request.method === "GET") {
          const result = await pool.query(
            `SELECT rt.id, rt.name
             FROM review_tag_links rtl
             JOIN review_tags rt ON rt.workspace_id = rtl.workspace_id AND rt.id = rtl.tag_id
             WHERE rtl.workspace_id = $1 AND rtl.review_id = $2 ORDER BY rt.name`,
            [workspaceId, reviewId],
          );
          sendJson(response, 200, { tags: result.rows });
          return;
        }
        if (request.method === "DELETE") {
          if (!subresourceId) {
            sendJson(response, 400, { error: "A tag ID is required." });
            return;
          }
          const result = await pool.query(
            `DELETE FROM review_tag_links
             WHERE workspace_id = $1 AND review_id = $2 AND tag_id = $3 RETURNING tag_id`,
            [workspaceId, reviewId, subresourceId],
          );
          if (!result.rowCount) {
            sendJson(response, 404, { error: "Review tag not found." });
            return;
          }
          await writeAudit(pool, {
            workspaceId, actorUserId: session.user.id, action: "review.tag.remove",
            resource: "business_review", resourceId: reviewId,
          });
          sendJson(response, 200, { removed: true });
          return;
        }
        if (request.method !== "POST") {
          sendJson(response, 405, { error: "Method not allowed." });
          return;
        }
        const body = await readJson(request);
        const name = typeof body.name === "string" ? body.name.trim() : "";
        if (!name || name.length > 60) {
          sendJson(response, 400, { error: "Tag names must be between 1 and 60 characters." });
          return;
        }
        const tag = await pool.query(
          `INSERT INTO review_tags (workspace_id, name, created_by)
           VALUES ($1, $2, $3)
           ON CONFLICT (workspace_id, name) DO UPDATE SET name = EXCLUDED.name
           RETURNING id, name`,
          [workspaceId, name, session.user.id],
        );
        await pool.query(
          `INSERT INTO review_tag_links (workspace_id, review_id, tag_id, added_by)
           VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
          [workspaceId, reviewId, tag.rows[0].id, session.user.id],
        );
        await writeAudit(pool, {
          workspaceId, actorUserId: session.user.id, action: "review.tag.add",
          resource: "business_review", resourceId: reviewId,
        });
        sendJson(response, 201, { tag: tag.rows[0] });
        return;
      }

      if (resource === "state") {
        if (request.method === "GET") {
          const result = await pool.query(
            `SELECT read_at FROM review_user_state
             WHERE workspace_id = $1 AND review_id = $2 AND user_id = $3`,
            [workspaceId, reviewId, session.user.id],
          );
          sendJson(response, 200, { read: Boolean(result.rows[0]?.read_at), readAt: result.rows[0]?.read_at || null });
          return;
        }
        if (request.method !== "PATCH") {
          sendJson(response, 405, { error: "Method not allowed." });
          return;
        }
        const body = await readJson(request);
        if (typeof body.read !== "boolean") {
          sendJson(response, 400, { error: "Provide a boolean read state." });
          return;
        }
        await pool.query(
          `INSERT INTO review_user_state (workspace_id, review_id, user_id, read_at)
           VALUES ($1, $2, $3, CASE WHEN $4 THEN now() ELSE NULL END)
           ON CONFLICT (workspace_id, review_id, user_id)
           DO UPDATE SET read_at = CASE WHEN $4 THEN now() ELSE NULL END, updated_at = now()`,
          [workspaceId, reviewId, session.user.id, body.read],
        );
        sendJson(response, 200, { read: body.read });
        return;
      }

      if (resource === "assignment") {
        if (request.method !== "PATCH") {
          sendJson(response, 405, { error: "Method not allowed." });
          return;
        }
        const body = await readJson(request);
        const assignee = typeof body.assignedUserId === "string" ? body.assignedUserId.trim() : "";
        if (assignee) {
          const member = await pool.query(
            `SELECT 1 FROM workspace_memberships
             WHERE workspace_id = $1 AND user_id = $2 AND status = 'active'`,
            [workspaceId, assignee],
          );
          if (!member.rowCount) {
            sendJson(response, 400, { error: "Choose an active member of this workspace." });
            return;
          }
        }
        const updated = await pool.query(
          `UPDATE business_reviews SET assigned_user_id = NULLIF($3, ''),
             assigned_at = CASE WHEN NULLIF($3, '') IS NULL THEN NULL ELSE now() END, updated_at = now()
           WHERE id = $1 AND workspace_id = $2 RETURNING assigned_user_id, assigned_at`,
          [reviewId, workspaceId, assignee],
        );
        await writeAudit(pool, {
          workspaceId, actorUserId: session.user.id, action: "review.assignment.update",
          resource: "business_review", resourceId: reviewId,
        });
        sendJson(response, 200, { assignment: updated.rows[0] });
        return;
      }

      if (resource === "media") {
        if (request.method !== "GET") {
          sendJson(response, 405, { error: "Method not allowed." });
          return;
        }
        const result = await pool.query(
          `SELECT id, media_type, visibility,
                  CASE WHEN visibility = 'public' AND public_url LIKE 'https://%' THEN public_url ELSE NULL END AS public_url,
                  created_at
           FROM review_media WHERE workspace_id = $1 AND review_id = $2 ORDER BY created_at`,
          [workspaceId, reviewId],
        );
        sendJson(response, 200, { media: result.rows });
        return;
      }

      if (resource === "updates") {
        if (request.method !== "GET") {
          sendJson(response, 405, { error: "Method not allowed." });
          return;
        }
        const result = await pool.query(
          `SELECT id, body, source, created_at
           FROM review_living_updates WHERE workspace_id = $1 AND review_id = $2
           ORDER BY created_at DESC`,
          [workspaceId, reviewId],
        );
        sendJson(response, 200, { updates: result.rows });
        return;
      }

      if (resource === "purchase") {
        if (request.method !== "GET") {
          sendJson(response, 405, { error: "Method not allowed." });
          return;
        }
        const result = await pool.query(
          `SELECT status, created_at, updated_at
           FROM purchase_verifications
           WHERE workspace_id = $1 AND business_review_id = $2
           ORDER BY updated_at DESC LIMIT 1`,
          [workspaceId, reviewId],
        );
        sendJson(response, 200, { verification: result.rows[0] || null });
        return;
      }

      if (resource === "disputes") {
        if (action === "appeal" && request.method === "PATCH" && subresourceId) {
          const body = await readJson(request);
          const appealDetails = typeof body.details === "string" ? body.details.trim() : "";
          if (appealDetails.length < 10 || appealDetails.length > 5000) {
            sendJson(response, 400, { error: "Appeal details must be between 10 and 5,000 characters." });
            return;
          }
          const appeal = await withDatabaseTransaction(pool, async (client) => {
            const current = await client.query(
              `SELECT id, status, appeal_status FROM review_disputes
               WHERE workspace_id = $1 AND review_id = $2 AND id = $3 FOR UPDATE`,
              [workspaceId, reviewId, subresourceId],
            );
            if (!current.rowCount) {
              throw Object.assign(new Error("Review dispute not found."), { status: 404 });
            }
            const resubmission = current.rows[0].appeal_status === "awaiting_information";
            if (resubmission) {
              await client.query(
                `UPDATE review_disputes
                 SET appeal_status = 'submitted', appeal_details = $1, updated_at = now()
                 WHERE id = $2`,
                [appealDetails, subresourceId],
              );
            } else if (["decision_upheld", "decision_removed"].includes(current.rows[0].status) &&
                       current.rows[0].appeal_status === null) {
              await client.query(
                `UPDATE review_disputes
                 SET status = 'appeal_submitted', appeal_status = 'submitted',
                     appeal_details = $1, updated_at = now()
                 WHERE id = $2`,
                [appealDetails, subresourceId],
              );
            } else {
              throw Object.assign(new Error("This review dispute is not eligible for an appeal or additional information."), { status: 409 });
            }
            const appealed = await client.query(
              `SELECT id, reason, details, status, appeal_details, appeal_status,
                      moderation_decision, moderation_reason, created_at, updated_at
               FROM review_disputes WHERE id = $1`,
              [subresourceId],
            );
            if (!resubmission) {
              await client.query(
                `UPDATE public.platform_admin_review_reports
                 SET status = 'escalated', updated_at = now()
                 WHERE legacy_dispute_id = $1`,
                [subresourceId],
              );
              await client.query(
                `UPDATE public.platform_admin_moderation_cases
                 SET status = 'escalated', updated_at = now(), completed_at = NULL
                 WHERE report_id = (
                   SELECT id FROM public.platform_admin_review_reports WHERE legacy_dispute_id = $1
                 )`,
                [subresourceId],
              );
            }
            await client.query(
              `INSERT INTO public.platform_admin_appeal_events
                 (appeal_type, appeal_id, actor_user_id, event_type, from_status, to_status, reason)
               VALUES ('review_dispute', $1, $2, $3, $4, 'submitted', $5)`,
              [
                subresourceId,
                session.user.id,
                resubmission ? "resubmitted" : "submitted",
                current.rows[0].appeal_status,
                appealDetails,
              ],
            );
            await writeAudit(client, {
              workspaceId, actorUserId: session.user.id, action: "review.dispute.appeal",
              resource: "review_dispute", resourceId: subresourceId,
            });
            return appealed.rows[0];
          });
          sendJson(response, 200, { dispute: appeal });
          return;
        }
        if (request.method === "GET") {
          const result = await pool.query(
            `SELECT id, reason, details, status, appeal_details, appeal_status,
                    appeal_decision_reason, appeal_reviewed_at,
                    moderation_decision, moderation_reason, created_at, updated_at, decided_at
             FROM review_disputes WHERE workspace_id = $1 AND review_id = $2
             ORDER BY created_at DESC`,
            [workspaceId, reviewId],
          );
          sendJson(response, 200, { disputes: result.rows });
          return;
        }
        if (request.method !== "POST" || subresourceId) {
          sendJson(response, 405, { error: "Method not allowed." });
          return;
        }
        const body = await readJson(request);
        const reason = typeof body.reason === "string" ? body.reason.trim() : "";
        const details = typeof body.details === "string" ? body.details.trim() : "";
        if (reason.length < 2 || reason.length > 80 || details.length < 10 || details.length > 5000) {
          sendJson(response, 400, { error: "Choose a report reason and provide supporting details (10–5,000 characters)." });
          return;
        }
        const categoryKey = ({
          fake: "fake_experience",
          fake_or_fabricated: "fake_experience",
          spam: "spam_promotion",
          spam_or_fake_engagement: "spam_promotion",
          harassment: "harassment_abuse",
          hate_speech: "harassment_abuse",
          personal_information: "private_information",
          private_information: "private_information",
          conflict_of_interest: "conflict_of_interest",
          incentivized: "incentivized_manipulated",
          incentivised: "incentivized_manipulated",
          irrelevant: "irrelevant_content",
          copyright: "copyright_violation",
          impersonation: "impersonation",
        })[reason.toLowerCase().replaceAll(" ", "_")] || "other_violation";
        const created = await withDatabaseTransaction(pool, async (client) => {
          const review = await client.query(
            `SELECT id FROM business_reviews
             WHERE workspace_id = $1 AND id = $2 FOR UPDATE`,
            [workspaceId, reviewId],
          );
          if (!review.rowCount) {
            throw Object.assign(new Error("Review not found in this workspace."), { status: 404 });
          }
          const active = await client.query(
            `SELECT id FROM review_disputes
             WHERE workspace_id = $1 AND review_id = $2
               AND status IN ('submitted', 'under_review', 'appeal_submitted')`,
            [workspaceId, reviewId],
          );
          if (active.rowCount) {
            throw Object.assign(new Error("An active report already exists for this review."), { status: 409 });
          }
          const dispute = await client.query(
            `INSERT INTO review_disputes (workspace_id, review_id, reporter_user_id, reason, details)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING id, reason, details, status, created_at`,
            [workspaceId, reviewId, session.user.id, reason, details],
          );
          const report = await client.query(
            `INSERT INTO public.platform_admin_review_reports
               (review_source, target_type, target_id, reporter_type, reporter_user_id,
                category_key, details, legacy_dispute_id)
             VALUES ('business', 'review', $1, 'business', $2, $3, $4, $5)
             RETURNING id`,
            [String(reviewId), session.user.id, categoryKey, details, dispute.rows[0].id],
          );
          await client.query(
            `INSERT INTO public.platform_admin_moderation_cases
               (report_id, review_source, target_type, target_id, category_key, indicator)
             VALUES ($1, 'business', 'review', $2, $3, 'reported')`,
            [report.rows[0].id, String(reviewId), categoryKey],
          );
          await writeAudit(client, {
            workspaceId, actorUserId: session.user.id, action: "review.dispute.submit",
            resource: "review_dispute", resourceId: dispute.rows[0].id,
          });
          await writeWorkspaceNotification(client, {
            workspaceId, category: "review_dispute", title: "Review policy report submitted",
            body: "A review has been reported for platform moderation.",
            href: `/screens/review_detail_response.html?reviewId=${encodeURIComponent(reviewId)}`,
          });
          return dispute.rows[0];
        });
        sendJson(response, 201, { dispute: created });
        return;
      }
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Review management request failed:", error.code || error.message);
      sendJson(response, 503, { error: "Review management request could not be completed." });
    }
    return;
  }
  if (workspaceDataMatch) {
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

      const [, workspaceId, resource, recordId] = workspaceDataMatch;
      const workspace = await requireWorkspaceAccess(pool, session.user.id, workspaceId);
      if (!workspace) {
        sendJson(response, 403, { error: "You do not have access to this workspace." });
        return;
      }
      if (!["GET", "POST", "PATCH", "DELETE"].includes(request.method)) {
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }
      if (resource === "dashboard" && request.method !== "GET") {
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }
      if (resource === "profile" && !["GET", "PATCH"].includes(request.method)) {
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }
      if (resource === "settings" && !["GET", "PATCH"].includes(request.method)) {
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }
      if (request.method === "GET" && recordId && resource !== "reviews") {
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }

      const permissionName = request.method === "GET"
        ? "records.read"
        : request.method === "DELETE" ? "records.delete" : "records.write";
      const permission = await requireWorkspacePermission(pool, session.user.id, workspaceId, permissionName);
      if (!permission) {
        sendJson(response, 403, { error: "You do not have permission to access this workspace data." });
        return;
      }
      if (request.method !== "GET" && ["profile", "settings"].includes(resource)
          && !["owner", "admin"].includes(workspace.role)) {
        sendJson(response, 403, { error: "Only workspace owners and admins may update these settings." });
        return;
      }

      if (resource === "customers" && !["GET", "POST"].includes(request.method)) {
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }

      if (resource === "dashboard") {
        const query = new URL(request.url, "http://localhost").searchParams;
        const from = query.get("from");
        const to = query.get("to");
        if ((from && Number.isNaN(Date.parse(from))) || (to && Number.isNaN(Date.parse(to)))) {
          sendJson(response, 400, { error: "Date range must contain valid dates." });
          return;
        }
        const rangeStart = from || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
        const rangeEnd = to || new Date().toISOString();
        const stats = await pool.query(
          `SELECT
             count(*) FILTER (WHERE br.status <> 'hidden')::int AS total_reviews,
             count(*) FILTER (
               WHERE br.status <> 'hidden' AND br.created_at >= $2::timestamptz AND br.created_at <= $3::timestamptz
             )::int AS range_reviews,
             count(*) FILTER (
               WHERE br.status = 'published' AND br.created_at >= $2::timestamptz AND br.created_at <= $3::timestamptz
             )::int AS published_range_reviews,
             count(*) FILTER (
               WHERE br.status = 'pending' AND br.created_at >= $2::timestamptz AND br.created_at <= $3::timestamptz
             )::int AS pending_reviews,
             round(avg(br.rating) FILTER (
               WHERE br.status = 'published' AND br.created_at >= $2::timestamptz AND br.created_at <= $3::timestamptz
             )::numeric, 2) AS average_rating,
             count(*) FILTER (
               WHERE br.status = 'published' AND br.is_verified
                 AND br.created_at >= $2::timestamptz AND br.created_at <= $3::timestamptz
             )::int AS verified_reviews,
             count(*) FILTER (
               WHERE br.status = 'published' AND NOT br.is_verified
                 AND br.created_at >= $2::timestamptz AND br.created_at <= $3::timestamptz
             )::int AS unverified_reviews,
             count(*) FILTER (
               WHERE br.status = 'published'
                 AND br.created_at >= $2::timestamptz AND br.created_at <= $3::timestamptz
                 AND EXISTS (
                   SELECT 1 FROM review_responses rr
                   WHERE rr.workspace_id = br.workspace_id
                     AND rr.status = 'published'
                     AND (rr.business_review_id = br.id OR
                       (rr.business_review_id IS NULL AND rr.review_record_id = br.legacy_record_id))
                 )
             )::int AS responded_reviews,
             count(*) FILTER (
               WHERE br.status = 'published'
                 AND br.created_at >= $2::timestamptz AND br.created_at <= $3::timestamptz
                 AND NOT EXISTS (
                   SELECT 1 FROM review_responses rr
                   WHERE rr.workspace_id = br.workspace_id
                     AND rr.status = 'published'
                     AND (rr.business_review_id = br.id OR
                       (rr.business_review_id IS NULL AND rr.review_record_id = br.legacy_record_id))
                 )
             )::int AS unanswered_reviews
           FROM business_reviews br
           WHERE br.workspace_id = $1`,
          [workspaceId, rangeStart, rangeEnd],
        );
        const totals = stats.rows[0];
        const responseRate = Number(totals.published_range_reviews)
          ? Math.round((Number(totals.responded_reviews) / Number(totals.published_range_reviews)) * 100)
          : 0;
        const ratingDistribution = await pool.query(
          `SELECT round(rating)::int AS rating, count(*)::int AS count
           FROM business_reviews
           WHERE workspace_id = $1 AND status = 'published'
             AND created_at >= $2::timestamptz AND created_at <= $3::timestamptz
           GROUP BY round(rating) ORDER BY rating DESC`,
          [workspaceId, rangeStart, rangeEnd],
        );
        const monthly = await pool.query(
          `SELECT date_trunc('month', created_at) AS month,
                  count(*)::int AS reviews,
                  round(avg(rating)::numeric, 2) AS average_rating
           FROM business_reviews
           WHERE workspace_id = $1 AND status = 'published'
             AND created_at >= $2::timestamptz AND created_at <= $3::timestamptz
           GROUP BY date_trunc('month', created_at)
           ORDER BY month`,
          [workspaceId, rangeStart, rangeEnd],
        );
        sendJson(response, 200, {
          workspace: { id: workspace.id, name: workspace.name },
          range: { from: rangeStart, to: rangeEnd },
          metrics: {
            totalReviews: Number(totals.total_reviews),
            rangeReviews: Number(totals.range_reviews),
            publishedRangeReviews: Number(totals.published_range_reviews),
            pendingReviews: Number(totals.pending_reviews),
            averageRating: totals.average_rating === null ? null : Number(totals.average_rating),
            verifiedReviews: Number(totals.verified_reviews),
            unverifiedReviews: Number(totals.unverified_reviews),
            respondedReviews: Number(totals.responded_reviews),
            unansweredReviews: Number(totals.unanswered_reviews),
            responseRate,
          },
          monthly: monthly.rows,
          ratingDistribution: ratingDistribution.rows,
        });
        return;
      }

      if (resource === "reviews") {
        if (request.method === "GET") {
          const query = new URL(request.url, "http://localhost").searchParams;
          const pageNumber = Math.max(1, Math.min(10000, Number.parseInt(query.get("page") || "1", 10) || 1));
          const pageSize = Math.max(1, Math.min(100, Number.parseInt(query.get("pageSize") || "25", 10) || 25));
          const searchTerm = (query.get("q") || "").trim();
          const rating = query.get("rating");
          const status = query.get("status");
          const category = query.get("category");
          const verified = query.get("verified");
          const minRating = query.get("minRating");
          const maxRating = query.get("maxRating");
          const from = query.get("from");
          const to = query.get("to");
          const reviewId = recordId || query.get("reviewId");
          if (rating && (Number.isNaN(Number(rating)) || Number(rating) < 1 || Number(rating) > 5)) {
            sendJson(response, 400, { error: "Rating filter must be between 1 and 5." });
            return;
          }
          if ((from && Number.isNaN(Date.parse(from))) || (to && Number.isNaN(Date.parse(to)))) {
            sendJson(response, 400, { error: "Date range must contain valid dates." });
            return;
          }
          const orderBy = {
            date: "br.created_at",
            rating: "br.rating",
            customer: "br.customer_name",
          }[query.get("sort") || "date"] || "br.created_at";
          const direction = query.get("direction") === "asc" ? "ASC" : "DESC";
          const values = [workspaceId];
          const clauses = ["br.workspace_id = $1", "br.status <> 'hidden'"];
          if (searchTerm) {
            values.push(`%${searchTerm}%`);
            clauses.push(`(br.customer_name ILIKE $${values.length} OR br.title ILIKE $${values.length} OR br.body ILIKE $${values.length})`);
          }
          if (rating) {
            values.push(Number(rating));
            clauses.push(`br.rating = $${values.length}`);
          }
          if (minRating && Number.isFinite(Number(minRating))) {
            values.push(Number(minRating));
            clauses.push(`br.rating >= $${values.length}`);
          }
          if (maxRating && Number.isFinite(Number(maxRating))) {
            values.push(Number(maxRating));
            clauses.push(`br.rating <= $${values.length}`);
          }
          if (category) {
            values.push(category);
            clauses.push(`br.category = $${values.length}`);
          }
          if (verified === "true" || verified === "false") {
            values.push(verified === "true");
            clauses.push(`br.is_verified = $${values.length}`);
          }
          if (status === "needs-review") clauses.push("br.status = 'pending'");
          if (status === "unanswered") {
            clauses.push(`br.status = 'published' AND NOT EXISTS (SELECT 1 FROM review_responses rr WHERE rr.workspace_id = br.workspace_id AND rr.status = 'published' AND (rr.business_review_id = br.id OR (rr.business_review_id IS NULL AND rr.review_record_id = br.legacy_record_id)))`);
          }
          if (status === "awaiting_response") {
            clauses.push(`br.status = 'published' AND NOT EXISTS (SELECT 1 FROM review_responses rr WHERE rr.workspace_id = br.workspace_id AND rr.status = 'published' AND (rr.business_review_id = br.id OR (rr.business_review_id IS NULL AND rr.review_record_id = br.legacy_record_id)))`);
          }
          if (status === "responded") {
            clauses.push(`EXISTS (SELECT 1 FROM review_responses rr WHERE rr.workspace_id = br.workspace_id AND rr.status = 'published' AND (rr.business_review_id = br.id OR (rr.business_review_id IS NULL AND rr.review_record_id = br.legacy_record_id)))`);
          }
          if (status === "reported") {
            clauses.push(`EXISTS (
              SELECT 1 FROM review_disputes rd
              WHERE rd.workspace_id = br.workspace_id AND rd.review_id = br.id
                AND rd.status IN ('submitted', 'under_review', 'appeal_submitted')
            )`);
          }
          if (reviewId && /^\d+$/.test(reviewId)) {
            values.push(reviewId);
            clauses.push(`br.id = $${values.length}`);
          }
          if (from) {
            values.push(from);
            clauses.push(`br.created_at >= $${values.length}::timestamptz`);
          }
          if (to) {
            values.push(to);
            clauses.push(`br.created_at <= $${values.length}::timestamptz`);
          }
          if (status === "unread") {
            values.push(session.user.id);
            clauses.push(`NOT EXISTS (
              SELECT 1 FROM review_user_state rus
              WHERE rus.workspace_id = br.workspace_id AND rus.review_id = br.id
                AND rus.user_id = $${values.length} AND rus.read_at IS NOT NULL
            )`);
          }
          const where = clauses.join(" AND ");
          const count = await pool.query(
            `SELECT count(*)::int AS total FROM business_reviews br WHERE ${where}`,
            values,
          );
          const summary = await pool.query(
            `SELECT
               count(*) FILTER (WHERE br.status <> 'hidden')::int AS total,
               round(avg(br.rating) FILTER (WHERE br.status = 'published')::numeric, 1) AS average_rating,
               count(*) FILTER (
                 WHERE br.status = 'published' AND NOT EXISTS (
                   SELECT 1 FROM review_responses rr
                   WHERE rr.workspace_id = br.workspace_id AND rr.status = 'published'
                     AND (rr.business_review_id = br.id OR
                       (rr.business_review_id IS NULL AND rr.review_record_id = br.legacy_record_id))
                 )
               )::int AS awaiting_response,
               count(*) FILTER (WHERE br.status = 'pending')::int AS pending_moderation,
               count(*) FILTER (WHERE br.status = 'published' AND br.is_verified)::int AS verified,
               count(*) FILTER (
                 WHERE NOT EXISTS (
                   SELECT 1 FROM review_user_state rus
                   WHERE rus.workspace_id = br.workspace_id AND rus.review_id = br.id
                     AND rus.user_id = $2 AND rus.read_at IS NOT NULL
                 )
               )::int AS unread,
               count(*) FILTER (
                 WHERE EXISTS (
                   SELECT 1 FROM review_disputes rd
                   WHERE rd.workspace_id = br.workspace_id AND rd.review_id = br.id
                     AND rd.status IN ('submitted', 'under_review', 'appeal_submitted')
                 )
               )::int AS reported
             FROM business_reviews br
             WHERE br.workspace_id = $1 AND br.status <> 'hidden'`,
            [workspaceId, session.user.id],
          );
          const selectColumns = `br.id, br.customer_name, br.rating, br.title, br.body, br.category,
                    br.product_id, br.service_id, br.assigned_user_id,
                    bp.name AS product_name, bs.name AS service_name,
                    br.is_verified, br.status, br.source, br.created_at, br.updated_at,
                    EXISTS (
                      SELECT 1 FROM review_responses rr
                      WHERE rr.workspace_id = br.workspace_id AND rr.status = 'published'
                        AND (rr.business_review_id = br.id OR
                          (rr.business_review_id IS NULL AND rr.review_record_id = br.legacy_record_id))
                    ) AS has_response,
                    NOT EXISTS (
                      SELECT 1 FROM review_user_state rus
                      WHERE rus.workspace_id = br.workspace_id AND rus.review_id = br.id
                        AND rus.user_id = $${values.push(session.user.id)} AND rus.read_at IS NOT NULL
                    ) AS is_unread,
                    EXISTS (
                      SELECT 1 FROM review_disputes rd
                      WHERE rd.workspace_id = br.workspace_id AND rd.review_id = br.id
                        AND rd.status IN ('submitted', 'under_review', 'appeal_submitted')
                    ) AS is_reported,
                    COALESCE((
                      SELECT jsonb_agg(rt.name ORDER BY rt.name)
                      FROM review_tag_links rtl
                      JOIN review_tags rt ON rt.workspace_id = rtl.workspace_id AND rt.id = rtl.tag_id
                      WHERE rtl.workspace_id = br.workspace_id AND rtl.review_id = br.id
                    ), '[]'::jsonb) AS tags,
                    (
                      SELECT pv.status FROM purchase_verifications pv
                      WHERE pv.workspace_id = br.workspace_id AND pv.business_review_id = br.id
                      ORDER BY pv.updated_at DESC LIMIT 1
                    ) AS purchase_verification,
                    (
                      SELECT pv.verification_method FROM purchase_verifications pv
                      WHERE pv.workspace_id = br.workspace_id AND pv.business_review_id = br.id
                      ORDER BY pv.updated_at DESC LIMIT 1
                    ) AS purchase_verification_method`;
          const exportCsv = query.get("export") === "csv";
          if (exportCsv) {
            const exported = await pool.query(
              `SELECT ${selectColumns}
               FROM business_reviews br
               LEFT JOIN business_products bp ON bp.workspace_id = br.workspace_id AND bp.id = br.product_id
               LEFT JOIN business_services bs ON bs.workspace_id = br.workspace_id AND bs.id = br.service_id
               WHERE ${where}
               ORDER BY ${orderBy} ${direction}, br.id DESC
               LIMIT 10000`,
              values,
            );
            const columns = ["id", "customer_name", "rating", "title", "body", "category", "status", "is_verified", "has_response", "is_unread", "is_reported", "created_at"];
            const csvCell = (value) => {
              const text = value === null || value === undefined ? "" : String(value);
              const safe = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
              return `"${safe.replaceAll('"', '""')}"`;
            };
            const csv = [
              columns.join(","),
              ...exported.rows.map((row) => columns.map((column) => csvCell(row[column])).join(",")),
            ].join("\r\n");
            response.writeHead(200, {
              "Content-Type": "text/csv; charset=utf-8",
              "Content-Disposition": 'attachment; filename="verity-reviews.csv"',
              "Cache-Control": "no-store",
              "X-Content-Type-Options": "nosniff",
            });
            response.end(csv);
            return;
          }
          values.push(pageSize, (pageNumber - 1) * pageSize);
          const reviews = await pool.query(
            `SELECT ${selectColumns}
             FROM business_reviews br
             LEFT JOIN business_products bp ON bp.workspace_id = br.workspace_id AND bp.id = br.product_id
             LEFT JOIN business_services bs ON bs.workspace_id = br.workspace_id AND bs.id = br.service_id
             WHERE ${where}
             ORDER BY ${orderBy} ${direction}, br.id DESC
             LIMIT $${values.length - 1} OFFSET $${values.length}`,
            values,
          );
          const total = Number(count.rows[0].total);
          sendJson(response, 200, {
            reviews: reviews.rows,
            page: pageNumber,
            pageSize,
            total,
            totalPages: Math.ceil(total / pageSize),
            summary: summary.rows[0],
          });
          return;
        }

        if (request.method === "POST") {
          sendJson(response, 403, { error: "Reviews can only be submitted by customers. Businesses cannot create reviews or set ratings and verification." });
          return;
        }

        if (!recordId) {
          sendJson(response, 400, { error: "A review ID is required for this operation." });
          return;
        }
        if (request.method === "DELETE") {
          sendJson(response, 403, { error: "Businesses cannot delete customer reviews. Submit a policy report if review content violates platform rules." });
          return;
        }
        sendJson(response, 405, { error: "Customer review content, ratings, and verification cannot be changed by businesses." });
        return;
      }

      if (resource === "profile") {
        if (request.method === "GET") {
          const profile = await pool.query(
            `SELECT business_name, description, category, website, public_email, brand_mark,
                    public_phone, address, updated_at
             FROM business_profiles WHERE workspace_id = $1`,
            [workspaceId],
          );
          sendJson(response, 200, { profile: profile.rows[0] || null });
          return;
        }
        if (request.method === "PATCH") {
          const body = await readJson(request);
          const name = typeof body.business_name === "string" ? body.business_name.trim()
            : typeof body.businessName === "string" ? body.businessName.trim()
              : workspace.name;
          const hasBrandMark = Object.hasOwn(body, "brand_mark") || Object.hasOwn(body, "brandMark");
          const brandMark = typeof body.brand_mark === "string" ? body.brand_mark.trim().toUpperCase()
            : typeof body.brandMark === "string" ? body.brandMark.trim().toUpperCase() : "";
          if (name.length < 2 || name.length > 160) {
            sendJson(response, 400, { error: "Business name must be between 2 and 160 characters." });
            return;
          }
          if (hasBrandMark && brandMark && !/^[A-Z0-9]{1,3}$/.test(brandMark)) {
            sendJson(response, 400, { error: "Brand mark must use one to three letters or numbers." });
            return;
          }
          const client = await pool.connect();
          let profile;
          let publicListing;
          try {
            await client.query("BEGIN");
            const result = await client.query(
              `INSERT INTO business_profiles
                 (workspace_id, business_name, description, category, website, public_email, public_phone, address, brand_mark)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $10)
               ON CONFLICT (workspace_id) DO UPDATE SET
                 business_name = EXCLUDED.business_name,
                 description = EXCLUDED.description,
                 category = EXCLUDED.category,
                 website = EXCLUDED.website,
                 brand_mark = CASE WHEN $9::boolean THEN EXCLUDED.brand_mark ELSE business_profiles.brand_mark END,
                 public_email = EXCLUDED.public_email,
                 public_phone = EXCLUDED.public_phone,
                 address = EXCLUDED.address,
                 updated_at = now()
               RETURNING business_name, description, category, website, public_email, brand_mark,
                         public_phone, address, updated_at`,
              [
                workspaceId,
                name,
                typeof body.description === "string" ? body.description.trim().slice(0, 5000) : "",
                typeof body.category === "string" ? body.category.trim().slice(0, 160) : "",
                typeof body.website === "string" ? body.website.trim().slice(0, 500) : "",
                typeof body.public_email === "string" ? body.public_email.trim().slice(0, 254)
                  : typeof body.publicEmail === "string" ? body.publicEmail.trim().slice(0, 254) : "",
                typeof body.public_phone === "string" ? body.public_phone.trim().slice(0, 40)
                  : typeof body.publicPhone === "string" ? body.publicPhone.trim().slice(0, 40) : "",
                JSON.stringify(body.address && typeof body.address === "object" && !Array.isArray(body.address) ? body.address : {}),
                hasBrandMark,
                brandMark,
              ],
            );
            profile = result.rows[0];
            await client.query(
              "UPDATE business_workspaces SET name = $1, updated_at = now() WHERE id = $2",
              [name, workspaceId],
            );
            publicListing = await syncPublicBusinessListing(client, workspaceId, profile);
            await client.query("COMMIT");
          } catch (error) {
            await client.query("ROLLBACK");
            throw error;
          } finally {
            client.release();
          }
          await writeAudit(pool, {
            workspaceId, actorUserId: session.user.id, action: "business_profile.update",
            resource: "business_profile",
          });
          sendJson(response, 200, {
            profile,
            publicListing,
          });
          return;
        }
      }

      if (resource === "settings") {
        if (request.method === "GET") {
          const settings = await pool.query(
            `SELECT w.name AS workspace_name, p.settings, p.updated_at
             FROM business_workspaces w
             LEFT JOIN workspace_preferences p ON p.workspace_id = w.id
             WHERE w.id = $1`,
            [workspaceId],
          );
          sendJson(response, 200, {
            workspaceName: settings.rows[0]?.workspace_name || workspace.name,
            settings: settings.rows[0]?.settings || {},
            updatedAt: settings.rows[0]?.updated_at || null,
          });
          return;
        }
        if (request.method === "PATCH") {
          const body = await readJson(request);
          if (!body || typeof body !== "object" || Array.isArray(body)) {
            sendJson(response, 400, { error: "Settings must be a JSON object." });
            return;
          }
          const workspaceName = typeof body.workspaceName === "string" ? body.workspaceName.trim() : "";
          if (workspaceName && (workspaceName.length < 2 || workspaceName.length > 160)) {
            sendJson(response, 400, { error: "Workspace name must be between 2 and 160 characters." });
            return;
          }
          if (workspaceName) {
            await pool.query(
              "UPDATE business_workspaces SET name = $1, updated_at = now() WHERE id = $2",
              [workspaceName, workspaceId],
            );
          }
          const preferencePatch = { ...body };
          delete preferencePatch.workspaceName;
          const result = await pool.query(
            `INSERT INTO workspace_preferences (workspace_id, settings)
             VALUES ($1, $2::jsonb)
             ON CONFLICT (workspace_id) DO UPDATE
               SET settings = workspace_preferences.settings || EXCLUDED.settings, updated_at = now()
             RETURNING settings, updated_at`,
            [workspaceId, JSON.stringify(preferencePatch)],
          );
          await writeAudit(pool, {
            workspaceId, actorUserId: session.user.id, action: "workspace_settings.update",
            resource: "workspace_settings",
          });
          sendJson(response, 200, {
            workspaceName: workspaceName || workspace.name,
            settings: result.rows[0].settings,
            updatedAt: result.rows[0].updated_at,
          });
          return;
        }
      }

      if (resource === "competitors") {
        if (request.method === "GET") {
          const competitors = await pool.query(
            `SELECT id, name, website, status, created_at, updated_at
             FROM business_competitors WHERE workspace_id = $1
             ORDER BY updated_at DESC, id DESC`,
            [workspaceId],
          );
          sendJson(response, 200, { competitors: competitors.rows });
          return;
        }
        if (request.method === "POST") {
          const body = await readJson(request);
          const name = typeof body.name === "string" ? body.name.trim() : "";
          if (name.length < 2 || name.length > 160) {
            sendJson(response, 400, { error: "Competitor name must be between 2 and 160 characters." });
            return;
          }
          const competitor = await pool.query(
            `INSERT INTO business_competitors (workspace_id, name, website)
             VALUES ($1, $2, $3) RETURNING id, name, website, status, created_at, updated_at`,
            [workspaceId, name, typeof body.website === "string" ? body.website.trim().slice(0, 500) : ""],
          );
          sendJson(response, 201, { competitor: competitor.rows[0] });
          return;
        }
        if (!recordId) {
          sendJson(response, 400, { error: "A competitor ID is required for this operation." });
          return;
        }
        if (request.method === "DELETE") {
          const deleted = await pool.query(
            "DELETE FROM business_competitors WHERE id = $1 AND workspace_id = $2 RETURNING id",
            [recordId, workspaceId],
          );
          if (!deleted.rowCount) {
            sendJson(response, 404, { error: "Competitor not found in this workspace." });
            return;
          }
          sendJson(response, 200, { deleted: true });
          return;
        }
        if (request.method === "PATCH") {
          const body = await readJson(request);
          if (body.status !== undefined && !["tracked", "paused"].includes(body.status)) {
            sendJson(response, 400, { error: "Competitor status is invalid." });
            return;
          }
          if (body.name !== undefined && (typeof body.name !== "string" || body.name.trim().length < 2)) {
            sendJson(response, 400, { error: "Competitor name must contain at least 2 characters." });
            return;
          }
          const updated = await pool.query(
            `UPDATE business_competitors
             SET name = COALESCE($3, name), website = COALESCE($4, website),
                 status = COALESCE($5, status), updated_at = now()
             WHERE id = $1 AND workspace_id = $2
             RETURNING id, name, website, status, created_at, updated_at`,
            [
              recordId, workspaceId,
              typeof body.name === "string" ? body.name.trim().slice(0, 160) : null,
              typeof body.website === "string" ? body.website.trim().slice(0, 500) : null,
              typeof body.status === "string" ? body.status : null,
            ],
          );
          if (!updated.rowCount) {
            sendJson(response, 404, { error: "Competitor not found in this workspace." });
            return;
          }
          sendJson(response, 200, { competitor: updated.rows[0] });
          return;
        }
      }

      if (resource === "customers") {
        if (request.method === "GET") {
          const customers = await pool.query(
            `SELECT id, name, email, phone, consent, created_at, updated_at
             FROM business_customers WHERE workspace_id = $1
             ORDER BY updated_at DESC, id DESC LIMIT 200`,
            [workspaceId],
          );
          sendJson(response, 200, { customers: customers.rows });
          return;
        }
        if (request.method === "POST") {
          const body = await readJson(request);
          const name = typeof body.name === "string" ? body.name.trim() : "";
          const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
          const phone = typeof body.phone === "string" ? body.phone.trim() : "";
          if (!email && !phone) {
            sendJson(response, 400, { error: "Provide a customer email address or phone number." });
            return;
          }
          const customer = await pool.query(
            `INSERT INTO business_customers (workspace_id, name, email, phone)
             VALUES ($1, NULLIF($2, ''), NULLIF($3, ''), NULLIF($4, ''))
             RETURNING id, name, email, phone, consent, created_at, updated_at`,
            [workspaceId, name.slice(0, 160), email.slice(0, 254), phone.slice(0, 40)],
          );
          sendJson(response, 201, { customer: customer.rows[0] });
          return;
        }
      }
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Workspace data request failed:", error.code || error.message);
      sendJson(response, 503, { error: "Workspace data could not be loaded or saved." });
    }
    return;
  }

  const workspaceMatch = pathname.match(/^\/api\/workspaces\/(\d+)(?:\/(members|onboarding))?$/);
  if (workspaceMatch) {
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
        sendJson(response, 401, { error: "Sign in to access workspaces." });
        return;
      }
      const [, workspaceId, subresource] = workspaceMatch;
      const allowedRoles = subresource === "members" ? ["owner", "admin"] : null;
      const workspace = await requireWorkspaceAccess(pool, session.user.id, workspaceId, allowedRoles);
      if (!workspace) {
        sendJson(response, 403, { error: "You do not have access to this workspace." });
        return;
      }

      if (subresource === "members") {
        if (request.method === "GET") {
          const result = await pool.query(
            `SELECT id, user_id, role, status, created_at, updated_at
             FROM workspace_memberships
             WHERE workspace_id = $1
             ORDER BY created_at`,
            [workspaceId],
          );
          sendJson(response, 200, { members: result.rows });
          return;
        }
        if (request.method !== "POST") {
          sendJson(response, 405, { error: "Method not allowed." });
          return;
        }
        const body = await readJson(request);
        const userId = typeof body.userId === "string" ? body.userId.trim() : "";
        const role = typeof body.role === "string" ? body.role : "member";
        if (!userId || !["admin", "member", "viewer"].includes(role)) {
          sendJson(response, 400, { error: "Provide a valid user ID and role." });
          return;
        }
        const existing = await pool.query(
          "SELECT id FROM workspace_memberships WHERE workspace_id=$1 AND user_id=$2",
          [workspaceId, userId],
        );
        if (!existing.rowCount) {
          await assertEntitlement(pool, workspaceId, "team_members", 1);
        }
        const result = await pool.query(
          `INSERT INTO workspace_memberships (workspace_id, user_id, role, status)
           VALUES ($1, $2, $3, 'active')
           ON CONFLICT (workspace_id, user_id)
           DO UPDATE SET role = EXCLUDED.role, status = 'active', updated_at = now()
           RETURNING id, user_id, role, status, created_at, updated_at`,
          [workspaceId, userId, role],
        );
        sendJson(response, 200, { member: result.rows[0] });
        return;
      }

      if (subresource === "onboarding") {
        if (request.method === "GET") {
          const result = await pool.query(
            `SELECT workspace_id, steps, completed_at, updated_at
             FROM workspace_onboarding WHERE workspace_id = $1`,
            [workspaceId],
          );
          sendJson(response, 200, { onboarding: result.rows[0] || null });
          return;
        }
        if (request.method !== "PATCH") {
          sendJson(response, 405, { error: "Method not allowed." });
          return;
        }
        const body = await readJson(request);
        if (!body.steps || typeof body.steps !== "object" || Array.isArray(body.steps)) {
          sendJson(response, 400, { error: "Onboarding steps must be an object." });
          return;
        }
        const allComplete = Object.values(body.steps).every((step) => step === true);
        const result = await pool.query(
          `UPDATE workspace_onboarding
           SET steps = $1::jsonb, completed_at = CASE WHEN $2 THEN now() ELSE NULL END, updated_at = now()
           WHERE workspace_id = $3
           RETURNING workspace_id, steps, completed_at, updated_at`,
          [JSON.stringify(body.steps), allComplete, workspaceId],
        );
        sendJson(response, 200, { onboarding: result.rows[0] });
        return;
      }

      if (request.method !== "GET" && request.method !== "PATCH") {
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }
      if (request.method === "PATCH") {
        if (!["owner", "admin"].includes(workspace.role)) {
          sendJson(response, 403, { error: "Only workspace owners and admins may update workspace settings." });
          return;
        }
        const body = await readJson(request);
        if (body.transferOwnerTo !== undefined) {
          if (workspace.role !== "owner") {
            sendJson(response, 403, { error: "Only the current workspace owner can transfer ownership." });
            return;
          }
          const targetUserId = typeof body.transferOwnerTo === "string"
            ? body.transferOwnerTo.trim()
            : "";
          if (!targetUserId || targetUserId === session.user.id) {
            sendJson(response, 400, { error: "Choose a different active workspace member as the new owner." });
            return;
          }
          const target = await pool.query(
            `SELECT id, user_id, status
             FROM workspace_memberships
             WHERE workspace_id=$1 AND user_id=$2 AND status='active'`,
            [workspaceId, targetUserId],
          );
          if (!target.rowCount) {
            sendJson(response, 404, { error: "Target member is not active in this workspace." });
            return;
          }
          await withDatabaseTransaction(pool, async (client) => {
            await client.query(
              `UPDATE workspace_memberships
               SET role='admin', updated_at=now()
               WHERE workspace_id=$1 AND user_id=$2`,
              [workspaceId, session.user.id],
            );
            await client.query(
              `UPDATE workspace_memberships
               SET role='owner', updated_at=now()
               WHERE workspace_id=$1 AND user_id=$2`,
              [workspaceId, targetUserId],
            );
            await client.query(
              `UPDATE business_workspaces
               SET owner_user_id=$2, updated_at=now()
               WHERE id=$1`,
              [workspaceId, targetUserId],
            );
          });
          await writeAudit(pool, {
            workspaceId,
            actorUserId: session.user.id,
            action: "workspace.owner.transfer",
            resource: "business_workspace",
            resourceId: workspaceId,
            metadata: { previousOwnerUserId: session.user.id, newOwnerUserId: targetUserId },
          });
          sendJson(response, 200, { transferred: true, ownerUserId: targetUserId });
          return;
        }
        const name = typeof body.name === "string" ? body.name.trim() : "";
        if (name && (name.length < 2 || name.length > 160)) {
          sendJson(response, 400, { error: "Workspace name must be between 2 and 160 characters." });
          return;
        }
        const status = typeof body.status === "string" ? body.status : "active";
        if (!["active", "suspended"].includes(status)) {
          sendJson(response, 400, { error: "Invalid workspace status." });
          return;
        }
        const result = await pool.query(
          `UPDATE business_workspaces
           SET name = COALESCE(NULLIF($1, ''), name), status = $2, updated_at = now()
           WHERE id = $3
           RETURNING id, name, slug, status, created_at, updated_at`,
          [name, status, workspaceId],
        );
        sendJson(response, 200, { workspace: result.rows[0] });
        return;
      }
      sendJson(response, 200, { workspace });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Workspace detail request failed:", error.code || error.message);
      sendJson(response, 503, { error: "Workspace request could not be completed." });
    }
    return;
  }

  const reviewResponsesMatch = pathname.match(/^\/api\/workspaces\/(\d+)\/reviews\/(\d+)\/responses(?:\/(\d+))?$/);
  if (reviewResponsesMatch) {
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
        sendJson(response, 401, { error: "Sign in to manage review responses." });
        return;
      }
      const [, workspaceId, reviewId, responseId] = reviewResponsesMatch;
      const workspace = await requireWorkspaceAccess(pool, session.user.id, workspaceId);
      if (!workspace) {
        sendJson(response, 403, { error: "You do not have access to this workspace." });
        return;
      }
      const permission = await requireWorkspacePermission(
        pool,
        session.user.id,
        workspaceId,
        request.method === "GET" ? "records.read" : "records.write",
      );
      if (!permission) {
        sendJson(response, 403, { error: "You do not have permission for review responses." });
        return;
      }
      const review = await pool.query(
        `SELECT id, legacy_record_id
         FROM business_reviews
         WHERE id = $1 AND workspace_id = $2
         LIMIT 1`,
        [reviewId, workspaceId],
      );
      if (!review.rowCount) {
        sendJson(response, 404, { error: "Review not found in this workspace." });
        return;
      }
      if (request.method === "GET") {
        const result = await pool.query(
          `SELECT id, body, status, published_at, created_at, updated_at
           FROM review_responses
           WHERE workspace_id = $1
             AND (business_review_id = $2 OR
               (business_review_id IS NULL AND review_record_id = $3))
           ORDER BY created_at DESC`,
          [workspaceId, reviewId, review.rows[0].legacy_record_id],
        );
        const history = await pool.query(
          `SELECT h.id, h.response_id, h.actor_user_id, h.body, h.status, h.recorded_at
           FROM review_response_history h
           JOIN review_responses rr ON rr.workspace_id = h.workspace_id AND rr.id = h.response_id
           WHERE h.workspace_id = $1 AND rr.business_review_id = $2
           ORDER BY h.recorded_at DESC LIMIT 200`,
          [workspaceId, reviewId],
        );
        sendJson(response, 200, { responses: result.rows, history: history.rows });
        return;
      }
      if (request.method === "DELETE" && responseId) {
        const responseRecord = await pool.query(
          `SELECT id, body, status FROM review_responses
           WHERE id = $1 AND workspace_id = $2 AND business_review_id = $3`,
          [responseId, workspaceId, reviewId],
        );
        if (!responseRecord.rowCount) {
          sendJson(response, 404, { error: "Business response not found." });
          return;
        }
        await withDatabaseTransaction(pool, async (client) => {
          await client.query(
            `INSERT INTO review_response_history (workspace_id, response_id, actor_user_id, body, status)
             VALUES ($1, $2, $3, $4, $5)`,
            [workspaceId, responseId, session.user.id, responseRecord.rows[0].body, responseRecord.rows[0].status],
          );
          await client.query(
            `UPDATE review_responses SET status = 'archived', updated_at = now()
             WHERE id = $1 AND workspace_id = $2`,
            [responseId, workspaceId],
          );
          await writeAudit(client, {
            workspaceId, actorUserId: session.user.id, action: "review.response.archive",
            resource: "review_response", resourceId: responseId,
          });
        });
        sendJson(response, 200, { archived: true });
        return;
      }
      if (request.method !== "POST" && !(request.method === "PATCH" && responseId)) {
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }
      const body = await readJson(request);
      const text = typeof body.body === "string" ? body.body.trim() : "";
      const status = typeof body.status === "string" ? body.status : "draft";
      if (!text || text.length > 5000) {
        sendJson(response, 400, { error: "Response text must be between 1 and 5,000 characters." });
        return;
      }
      if (!["draft", "published"].includes(status)) {
        sendJson(response, 400, { error: "A response can only be saved as draft or published." });
        return;
      }
      if (request.method === "PATCH") {
        const existing = await pool.query(
          `SELECT id, body, status FROM review_responses
           WHERE id = $1 AND workspace_id = $2 AND business_review_id = $3`,
          [responseId, workspaceId, reviewId],
        );
        if (!existing.rowCount) {
          sendJson(response, 404, { error: "Business response not found." });
          return;
        }
        const result = await withDatabaseTransaction(pool, async (client) => {
          await client.query(
            `INSERT INTO review_response_history (workspace_id, response_id, actor_user_id, body, status)
             VALUES ($1, $2, $3, $4, $5)`,
            [workspaceId, responseId, session.user.id, existing.rows[0].body, existing.rows[0].status],
          );
          const updated = await client.query(
            `UPDATE review_responses
             SET body = $3, status = $4,
                 published_at = CASE WHEN $4 = 'published' THEN COALESCE(published_at, now()) ELSE NULL END,
                 updated_at = now()
             WHERE id = $1 AND workspace_id = $2
             RETURNING id, body, status, published_at, created_at, updated_at`,
            [responseId, workspaceId, text, status],
          );
          await writeAudit(client, {
            workspaceId, actorUserId: session.user.id, action: "review.response.update",
            resource: "review_response", resourceId: responseId,
          });
          return updated.rows[0];
        });
        sendJson(response, 200, { response: result });
        return;
      }
      const created = await withDatabaseTransaction(pool, async (client) => {
        const result = await client.query(
          `INSERT INTO review_responses
             (workspace_id, review_record_id, business_review_id, author_user_id, body, status,
              published_at)
           VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $6 = 'published' THEN now() ELSE NULL END)
           RETURNING id, body, status, published_at, created_at, updated_at`,
          [workspaceId, review.rows[0].legacy_record_id, reviewId, session.user.id, text, status],
        );
        await writeAudit(client, {
          workspaceId, actorUserId: session.user.id, action: "review.response.create",
          resource: "review_response", resourceId: result.rows[0].id,
        });
        if (status === "published") {
          await writeWorkspaceNotification(client, {
            workspaceId, category: "review_response", title: "Business response published",
            body: "A response is now available on the public profile API.",
            href: `/screens/review_detail_response.html?reviewId=${encodeURIComponent(reviewId)}`,
          });
        }
        return result.rows[0];
      });
      sendJson(response, 201, { response: created });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Review response request failed:", error.code || error.message);
      sendJson(response, 503, { error: "Review response could not be saved." });
    }
    return;
  }

  const questionsMatch = pathname.match(/^\/api\/workspaces\/(\d+)\/questions(?:\/(\d+)(?:\/answers(?:\/(\d+))?)?)?$/);
  if (questionsMatch) {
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
        sendJson(response, 401, { error: "Sign in to manage customer questions." });
        return;
      }
      const [, workspaceId, questionId, answerId] = questionsMatch;
      if (!await requireWorkspaceAccess(pool, session.user.id, workspaceId)) {
        sendJson(response, 403, { error: "You do not have access to this workspace." });
        return;
      }
      const permissionName = request.method === "GET" ? "records.read" : "records.write";
      if (!await requireWorkspacePermission(pool, session.user.id, workspaceId, permissionName)) {
        sendJson(response, 403, { error: "You do not have permission to manage customer questions." });
        return;
      }
      if (request.method === "GET" && !questionId) {
        const query = new URL(request.url, "http://localhost").searchParams;
        const status = query.get("status");
        const searchTerm = (query.get("q") || "").trim();
        const values = [workspaceId];
        const clauses = ["q.workspace_id = $1"];
        if (status && ["unanswered", "answered", "hidden"].includes(status)) {
          values.push(status);
          clauses.push(`q.status = $${values.length}`);
        }
        if (searchTerm) {
          values.push(`%${searchTerm}%`);
          clauses.push(`q.question ILIKE $${values.length}`);
        }
        const result = await pool.query(
          `SELECT q.id, q.product_id, q.service_id, q.question, q.status, q.created_at,
                  q.updated_at, a.id AS answer_id, a.body AS answer, a.status AS answer_status,
                  a.published_at AS answer_published_at
           FROM business_questions q
           LEFT JOIN LATERAL (
             SELECT id, body, status, published_at FROM business_question_answers
             WHERE workspace_id = q.workspace_id AND question_id = q.id AND status <> 'archived'
             ORDER BY updated_at DESC, id DESC LIMIT 1
           ) a ON true
           WHERE ${clauses.join(" AND ")}
           ORDER BY q.created_at DESC LIMIT 200`,
          values,
        );
        sendJson(response, 200, { questions: result.rows });
        return;
      }
      if (!questionId || !pathname.includes("/answers")) {
        sendJson(response, 405, { error: "Questions are submitted by customers and are read-only to businesses." });
        return;
      }
      const question = await pool.query(
        "SELECT id, status FROM business_questions WHERE workspace_id = $1 AND id = $2",
        [workspaceId, questionId],
      );
      if (!question.rowCount) {
        sendJson(response, 404, { error: "Customer question not found." });
        return;
      }
      if (request.method === "GET") {
        const [answers, history] = await Promise.all([
          pool.query(
            `SELECT id, author_user_id, body, status, published_at, created_at, updated_at
             FROM business_question_answers
             WHERE workspace_id = $1 AND question_id = $2
             ORDER BY created_at DESC`,
            [workspaceId, questionId],
          ),
          pool.query(
            `SELECT id, answer_id, actor_user_id, body, status, recorded_at
             FROM business_question_answer_history
             WHERE workspace_id = $1 AND question_id = $2
             ORDER BY recorded_at DESC LIMIT 200`,
            [workspaceId, questionId],
          ),
        ]);
        sendJson(response, 200, { answers: answers.rows, history: history.rows });
        return;
      }
      const body = await readJson(request);
      const answerBody = typeof body.body === "string" ? body.body.trim() : "";
      const status = typeof body.status === "string" ? body.status : "published";
      if (!answerBody || answerBody.length > 5000 || !["draft", "published"].includes(status)) {
        sendJson(response, 400, { error: "Answer text must be 1–5,000 characters and status draft or published." });
        return;
      }
      if (request.method === "POST") {
        const created = await withDatabaseTransaction(pool, async (client) => {
          const result = await client.query(
            `INSERT INTO business_question_answers
               (workspace_id, question_id, author_user_id, body, status, published_at)
             VALUES ($1, $2, $3, $4, $5, CASE WHEN $5 = 'published' THEN now() ELSE NULL END)
             RETURNING id, body, status, published_at, created_at, updated_at`,
            [workspaceId, questionId, session.user.id, answerBody, status],
          );
          await client.query(
            `UPDATE business_questions SET status = $3, updated_at = now()
             WHERE workspace_id = $1 AND id = $2`,
            [workspaceId, questionId, status === "published" ? "answered" : "unanswered"],
          );
          await writeAudit(client, {
            workspaceId, actorUserId: session.user.id, action: "customer_question.answer.create",
            resource: "business_question", resourceId: questionId,
          });
          if (status === "published") {
            await writeWorkspaceNotification(client, {
              workspaceId, category: "question_answer", title: "Customer question answered",
              body: "An official answer is available on the public profile API.",
              href: "/screens/all_reviews.html#questions",
            });
          }
          return result.rows[0];
        });
        sendJson(response, 201, { answer: created });
        return;
      }
      if (request.method !== "PATCH" || !answerId) {
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }
      const current = await pool.query(
        `SELECT id, body, status FROM business_question_answers
         WHERE workspace_id = $1 AND question_id = $2 AND id = $3`,
        [workspaceId, questionId, answerId],
      );
      if (!current.rowCount) {
        sendJson(response, 404, { error: "Question answer not found." });
        return;
      }
      const updated = await withDatabaseTransaction(pool, async (client) => {
        await client.query(
          `INSERT INTO business_question_answer_history
             (workspace_id, question_id, answer_id, actor_user_id, body, status)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [workspaceId, questionId, answerId, session.user.id, current.rows[0].body, current.rows[0].status],
        );
        const result = await client.query(
          `UPDATE business_question_answers
           SET body = $4, status = $5,
               published_at = CASE WHEN $5 = 'published' THEN COALESCE(published_at, now()) ELSE NULL END,
               updated_at = now()
           WHERE workspace_id = $1 AND question_id = $2 AND id = $3
           RETURNING id, body, status, published_at, created_at, updated_at`,
          [workspaceId, questionId, answerId, answerBody, status],
        );
        await client.query(
          `UPDATE business_questions SET status = $3, updated_at = now()
           WHERE workspace_id = $1 AND id = $2`,
          [workspaceId, questionId, status === "published" ? "answered" : "unanswered"],
        );
        await writeAudit(client, {
          workspaceId, actorUserId: session.user.id, action: "customer_question.answer.update",
          resource: "business_question", resourceId: questionId,
        });
        return result.rows[0];
      });
      sendJson(response, 200, { answer: updated });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Customer question request failed:", error.code || error.message);
      sendJson(response, 503, { error: "Customer question request could not be completed." });
    }
    return;
  }

  const notificationsMatch = pathname.match(/^\/api\/workspaces\/(\d+)\/notifications(?:\/(\d+)\/read|\/read-all)?$/);
  if (notificationsMatch) {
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
        sendJson(response, 401, { error: "Sign in to view notifications." });
        return;
      }
      const [, workspaceId, notificationId] = notificationsMatch;
      if (!await requireWorkspaceAccess(pool, session.user.id, workspaceId)) {
        sendJson(response, 403, { error: "You do not have access to this workspace." });
        return;
      }
      const permissionName = request.method === "GET" ? "records.read" : "records.write";
      if (!await requireWorkspacePermission(pool, session.user.id, workspaceId, permissionName)) {
        sendJson(response, 403, { error: "You do not have permission to view notifications." });
        return;
      }
      if (request.method === "GET" && !notificationId && !pathname.endsWith("/read-all")) {
        const result = await pool.query(
          `SELECT n.id, n.category, n.title, n.body, n.href, n.created_at,
                  n.priority, n.purpose, n.delivery_status,
                  CASE WHEN nr.read_at IS NOT NULL OR n.status = 'read' THEN 'read' ELSE 'unread' END AS status
           FROM workspace_notifications n
           LEFT JOIN workspace_notification_reads nr ON nr.notification_id = n.id AND nr.user_id = $2
           LEFT JOIN platform_notification_categories category
             ON category.category = n.category AND category.active = true
           LEFT JOIN platform_notification_preferences preference
             ON preference.user_id = $2 AND preference.category = n.category
           WHERE n.workspace_id = $1 AND (n.recipient_user_id IS NULL OR n.recipient_user_id = $2)
             AND (category.category IS NULL OR category.mandatory
                  OR COALESCE(preference.enabled, category.default_enabled))
           ORDER BY n.created_at DESC LIMIT 200`,
          [workspaceId, session.user.id],
        );
        sendJson(response, 200, { notifications: result.rows });
        return;
      }
      if (request.method !== "PATCH") {
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }
      if (pathname.endsWith("/read-all")) {
        const result = await pool.query(
          `INSERT INTO workspace_notification_reads (notification_id, user_id)
           SELECT n.id, $2 FROM workspace_notifications n
           WHERE n.workspace_id = $1 AND (n.recipient_user_id IS NULL OR n.recipient_user_id = $2)
             AND NOT EXISTS (
               SELECT 1 FROM platform_notification_categories category
               LEFT JOIN platform_notification_preferences preference
                 ON preference.user_id = $2 AND preference.category = category.category
               WHERE category.category = n.category AND category.active = true
                 AND NOT category.mandatory
                 AND NOT COALESCE(preference.enabled, category.default_enabled)
             )
           ON CONFLICT (notification_id, user_id) DO UPDATE SET read_at = now()
           RETURNING notification_id`,
          [workspaceId, session.user.id],
        );
        sendJson(response, 200, { read: result.rowCount });
        return;
      }
      const result = await pool.query(
        `INSERT INTO workspace_notification_reads (notification_id, user_id)
         SELECT n.id, $3 FROM workspace_notifications n
         WHERE n.id = $2 AND n.workspace_id = $1
           AND (n.recipient_user_id IS NULL OR n.recipient_user_id = $3)
           AND NOT EXISTS (
             SELECT 1 FROM platform_notification_categories category
             LEFT JOIN platform_notification_preferences preference
               ON preference.user_id = $3 AND preference.category = category.category
             WHERE category.category = n.category AND category.active = true
               AND NOT category.mandatory
               AND NOT COALESCE(preference.enabled, category.default_enabled)
           )
         ON CONFLICT (notification_id, user_id) DO UPDATE SET read_at = now()
         RETURNING notification_id`,
        [workspaceId, notificationId, session.user.id],
      );
      if (!result.rowCount) {
        sendJson(response, 404, { error: "Notification not found in this workspace." });
        return;
      }
      sendJson(response, 200, { read: true });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Workspace notification request failed:", error.code || error.message);
      sendJson(response, 503, { error: "Notifications could not be loaded or updated." });
    }
    return;
  }

  const notificationPreferencesMatch = pathname.match(
    /^\/api\/workspaces\/(\d+)\/notification-preferences$/,
  );
  if (notificationPreferencesMatch) {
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
        sendJson(response, 401, { error: "Sign in to manage notification preferences." });
        return;
      }
      const workspaceId = notificationPreferencesMatch[1];
      if (!await requireWorkspaceAccess(pool, session.user.id, workspaceId)) {
        sendJson(response, 403, { error: "You do not have access to this workspace." });
        return;
      }
      const permissionName = request.method === "GET" ? "records.read" : "records.write";
      if (!await requireWorkspacePermission(pool, session.user.id, workspaceId, permissionName)) {
        sendJson(response, 403, { error: "You do not have permission to manage notification preferences." });
        return;
      }
      if (request.method === "GET") {
        const result = await pool.query(
          `SELECT category.category, category.label, category.purpose,
                  category.mandatory,
                  COALESCE(preference.enabled, category.default_enabled) AS enabled
           FROM platform_notification_categories category
           LEFT JOIN platform_notification_preferences preference
             ON preference.user_id = $1 AND preference.category = category.category
           WHERE category.active = true AND category.audience IN ('business', 'all')
           ORDER BY category.mandatory DESC, category.purpose, category.label`,
          [session.user.id],
        );
        sendJson(response, 200, { preferences: result.rows });
        return;
      }
      if (request.method !== "PATCH") {
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }
      const body = await readJson(request);
      const preferences = body.preferences;
      if (!Array.isArray(preferences) || !preferences.length || preferences.length > 50 ||
          preferences.some((item) => !item || typeof item.category !== "string" ||
            !/^[a-z][a-z0-9_]{1,79}$/.test(item.category) || typeof item.enabled !== "boolean") ||
          new Set(preferences.map((item) => item.category)).size !== preferences.length) {
        sendJson(response, 400, { error: "Choose valid notification preference settings." });
        return;
      }
      const saved = await withDatabaseTransaction(pool, async (client) => {
        const categories = await client.query(
          `SELECT category, mandatory FROM platform_notification_categories
           WHERE category = ANY($1::text[]) AND active = true
             AND audience IN ('business', 'all')`,
          [preferences.map((item) => item.category)],
        );
        if (categories.rowCount !== preferences.length ||
            preferences.some((item) => categories.rows.some((category) =>
              category.category === item.category && category.mandatory && !item.enabled))) {
          return false;
        }
        for (const preference of preferences) {
          await client.query(
            `INSERT INTO platform_notification_preferences (user_id, category, enabled)
             VALUES ($1, $2, $3)
             ON CONFLICT (user_id, category) DO UPDATE
               SET enabled = EXCLUDED.enabled, updated_at = now()`,
            [session.user.id, preference.category, preference.enabled],
          );
          await client.query(
            `INSERT INTO platform_notification_preference_history
               (user_id, category, enabled, changed_by)
             VALUES ($1, $2, $3, $1)`,
            [session.user.id, preference.category, preference.enabled],
          );
        }
        await writeAudit(client, {
          workspaceId,
          actorUserId: session.user.id,
          action: "notification_preferences.updated",
          resource: "notification_preferences",
          metadata: { categories: preferences.map((item) => item.category) },
        });
        return true;
      });
      if (!saved) {
        sendJson(response, 400, {
          error: "One or more categories are unavailable or mandatory and cannot be disabled.",
        });
        return;
      }
      sendJson(response, 200, { updated: preferences.length });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Notification preference request failed:", error.code || error.message);
      sendJson(response, 503, { error: "Notification preferences could not be loaded or updated." });
    }
    return;
  }

  const issuesMatch = pathname.match(/^\/api\/workspaces\/(\d+)\/issues(?:\/(\d+)(?:\/(events))?)?$/);
  const responseTemplatesMatch = pathname.match(/^\/api\/workspaces\/(\d+)\/review-response-templates(?:\/(\d+))?$/);
  if (responseTemplatesMatch) {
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
        sendJson(response, 401, { error: "Sign in to manage response templates." });
        return;
      }
      const [, workspaceId, templateId] = responseTemplatesMatch;
      if (!await requireWorkspaceAccess(pool, session.user.id, workspaceId)) {
        sendJson(response, 403, { error: "You do not have access to this workspace." });
        return;
      }
      const permissionName = request.method === "GET" ? "records.read"
        : request.method === "DELETE" ? "records.delete" : "records.write";
      if (!await requireWorkspacePermission(pool, session.user.id, workspaceId, permissionName)) {
        sendJson(response, 403, { error: "You do not have permission to manage response templates." });
        return;
      }
      if (request.method === "GET") {
        const result = await pool.query(
          `SELECT id, name, body, created_at, updated_at
           FROM review_response_templates WHERE workspace_id = $1
           ORDER BY name LIMIT 200`,
          [workspaceId],
        );
        sendJson(response, 200, { templates: result.rows });
        return;
      }
      if (request.method === "DELETE" && templateId) {
        const deleted = await pool.query(
          "DELETE FROM review_response_templates WHERE workspace_id = $1 AND id = $2 RETURNING id",
          [workspaceId, templateId],
        );
        if (!deleted.rowCount) {
          sendJson(response, 404, { error: "Response template not found." });
          return;
        }
        await writeAudit(pool, {
          workspaceId, actorUserId: session.user.id, action: "review.response_template.delete",
          resource: "review_response_template", resourceId: templateId,
        });
        sendJson(response, 200, { deleted: true });
        return;
      }
      if (request.method !== "POST" && !(request.method === "PATCH" && templateId)) {
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }
      const body = await readJson(request);
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const templateBody = typeof body.body === "string" ? body.body.trim() : "";
      if (name.length < 2 || name.length > 120 || !templateBody || templateBody.length > 5000) {
        sendJson(response, 400, { error: "Template name must be 2–120 characters and response text 1–5,000 characters." });
        return;
      }
      const result = request.method === "PATCH"
        ? await pool.query(
          `UPDATE review_response_templates SET name = $3, body = $4, updated_at = now()
           WHERE workspace_id = $1 AND id = $2
           RETURNING id, name, body, created_at, updated_at`,
          [workspaceId, templateId, name, templateBody],
        )
        : await pool.query(
          `INSERT INTO review_response_templates (workspace_id, name, body, created_by)
           VALUES ($1, $2, $3, $4)
           RETURNING id, name, body, created_at, updated_at`,
          [workspaceId, name, templateBody, session.user.id],
        );
      if (!result.rowCount) {
        sendJson(response, 404, { error: "Response template not found." });
        return;
      }
      await writeAudit(pool, {
        workspaceId, actorUserId: session.user.id,
        action: request.method === "PATCH" ? "review.response_template.update" : "review.response_template.create",
        resource: "review_response_template", resourceId: result.rows[0].id,
      });
      sendJson(response, request.method === "POST" ? 201 : 200, { template: result.rows[0] });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Review response template request failed:", error.code || error.message);
      sendJson(response, 503, { error: "Response template request could not be completed." });
    }
    return;
  }

  if (issuesMatch) {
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
        sendJson(response, 401, { error: "Sign in to manage customer issues." });
        return;
      }
      const [, workspaceId, issueId, subresource] = issuesMatch;
      const workspace = await requireWorkspaceAccess(pool, session.user.id, workspaceId);
      if (!workspace) {
        sendJson(response, 403, { error: "You do not have access to this workspace." });
        return;
      }
      const permission = await requireWorkspacePermission(
        pool,
        session.user.id,
        workspaceId,
        request.method === "GET" ? "records.read"
          : request.method === "DELETE" ? "records.delete" : "records.write",
      );
      if (!permission) {
        sendJson(response, 403, { error: "You do not have permission for customer issues." });
        return;
      }

      if (subresource === "events") {
        if (request.method === "GET") {
          const result = await pool.query(
            `SELECT e.id, e.actor_user_id, e.event_type, e.message, e.created_at
             FROM customer_issue_events e
             JOIN customer_issues i ON i.id = e.issue_id
             WHERE i.workspace_id = $1 AND e.issue_id = $2
             ORDER BY e.created_at DESC`,
            [workspaceId, issueId],
          );
          sendJson(response, 200, { events: result.rows });
          return;
        }
        if (request.method !== "POST") {
          sendJson(response, 405, { error: "Method not allowed." });
          return;
        }
        const body = await readJson(request);
        const eventType = typeof body.eventType === "string" ? body.eventType.trim() : "";
        const message = typeof body.message === "string" ? body.message.trim() : "";
        if (!eventType || eventType.length > 80 || !message || message.length > 5000) {
          sendJson(response, 400, { error: "Provide a valid event type and message." });
          return;
        }
        const issue = await pool.query(
          "SELECT id FROM customer_issues WHERE id = $1 AND workspace_id = $2",
          [issueId, workspaceId],
        );
        if (!issue.rowCount) {
          sendJson(response, 404, { error: "Customer issue not found." });
          return;
        }
        const result = await pool.query(
          `INSERT INTO customer_issue_events (issue_id, actor_user_id, event_type, message)
           VALUES ($1, $2, $3, $4)
           RETURNING id, actor_user_id, event_type, message, created_at`,
          [issueId, session.user.id, eventType, message],
        );
        sendJson(response, 201, { event: result.rows[0] });
        return;
      }

      if (request.method === "GET") {
        const query = new URL(request.url, "http://localhost").searchParams;
        const statusFilter = query.get("status");
        const values = [workspaceId];
        const clauses = ["i.workspace_id = $1"];
        if (statusFilter && ["open", "in_progress", "awaiting_customer", "resolved", "reopened", "escalated"].includes(statusFilter)) {
          values.push(statusFilter);
          clauses.push(`i.status = $${values.length}`);
        }
        const searchTerm = (query.get("q") || "").trim();
        if (searchTerm) {
          values.push(`%${searchTerm}%`);
          clauses.push(`(i.summary ILIKE $${values.length} OR i.category ILIKE $${values.length} OR i.reporter_name ILIKE $${values.length})`);
        }
        const result = await pool.query(
          `SELECT i.id, i.review_record_id, i.business_review_id, i.reporter_name, i.summary, i.category, i.priority, i.status,
                  assigned_user_id, due_at, business_resolved_at, customer_confirmed_at, reopened_at, created_at, updated_at
           FROM customer_issues i
           WHERE ${clauses.join(" AND ")}
           ORDER BY i.updated_at DESC
           LIMIT 200`,
          values,
        );
        const summary = await pool.query(
          `SELECT count(*)::int AS total,
                  count(*) FILTER (WHERE status NOT IN ('resolved'))::int AS open,
                  count(*) FILTER (WHERE status = 'resolved' AND updated_at >= now() - interval '90 days')::int AS resolved_90d,
                  round(avg(extract(epoch FROM (business_resolved_at - created_at)) / 3600)
                    FILTER (WHERE business_resolved_at IS NOT NULL AND created_at >= now() - interval '90 days'), 1) AS avg_resolution_hours
           FROM customer_issues WHERE workspace_id = $1`,
          [workspaceId],
        );
        sendJson(response, 200, { issues: result.rows, summary: summary.rows[0] });
        return;
      }
      if (issueId && request.method === "DELETE") {
        const deleted = await pool.query(
          "DELETE FROM customer_issues WHERE id = $1 AND workspace_id = $2 RETURNING id",
          [issueId, workspaceId],
        );
        if (!deleted.rowCount) {
          sendJson(response, 404, { error: "Customer issue not found." });
          return;
        }
        await writeAudit(pool, {
          workspaceId, actorUserId: session.user.id, action: "customer_issue.delete",
          resource: "customer_issue", resourceId: issueId,
        });
        sendJson(response, 200, { deleted: true });
        return;
      }
      if (issueId && request.method === "PATCH") {
        const body = await readJson(request);
        const statuses = new Set(["open", "in_progress", "awaiting_customer", "resolved", "reopened", "escalated"]);
        const priorities = new Set(["low", "medium", "high", "urgent"]);
        if (body.status !== undefined && !statuses.has(body.status)) {
          sendJson(response, 400, { error: "Issue status is invalid." });
          return;
        }
        if (body.priority !== undefined && !priorities.has(body.priority)) {
          sendJson(response, 400, { error: "Issue priority is invalid." });
          return;
        }
        if (typeof body.assignedUserId === "string" && body.assignedUserId.trim()) {
          const member = await pool.query(
            `SELECT 1 FROM workspace_memberships
             WHERE workspace_id = $1 AND user_id = $2 AND status = 'active'`,
            [workspaceId, body.assignedUserId.trim()],
          );
          if (!member.rowCount) {
            sendJson(response, 400, { error: "Choose an active member of this workspace." });
            return;
          }
        }
        const result = await pool.query(
          `UPDATE customer_issues
           SET status = COALESCE($3, status),
               priority = COALESCE($4, priority),
               assigned_user_id = CASE WHEN $8 THEN NULLIF($5, '') ELSE assigned_user_id END,
               business_resolved_at = CASE
                 WHEN $3 = 'resolved' THEN now()
                 WHEN $3 IN ('open', 'reopened') THEN NULL
                 ELSE business_resolved_at END,
               reopened_at = CASE WHEN $3 = 'reopened' THEN now() ELSE reopened_at END,
               due_at = CASE WHEN $6 THEN NULLIF($7, '')::timestamptz ELSE due_at END,
               updated_at = now()
           WHERE id = $1 AND workspace_id = $2
           RETURNING id, review_record_id, business_review_id, reporter_name, summary, category, priority, status,
                     assigned_user_id, due_at, business_resolved_at, customer_confirmed_at, reopened_at, created_at, updated_at`,
          [
            issueId, workspaceId,
            typeof body.status === "string" ? body.status : null,
            typeof body.priority === "string" ? body.priority : null,
            typeof body.assignedUserId === "string" ? body.assignedUserId.trim() : null,
            Object.hasOwn(body, "dueAt"),
            typeof body.dueAt === "string" ? body.dueAt : "",
            Object.hasOwn(body, "assignedUserId"),
          ],
        );
        if (!result.rowCount) {
          sendJson(response, 404, { error: "Customer issue not found." });
          return;
        }
        if (typeof body.status === "string") {
          await pool.query(
            `INSERT INTO customer_issue_events (issue_id, actor_user_id, event_type, message)
             VALUES ($1, $2, 'status_changed', $3)`,
            [issueId, session.user.id, `Issue status set to ${body.status.replaceAll("_", " ")} by the business.`],
          );
        }
        if (Object.hasOwn(body, "assignedUserId")) {
          await pool.query(
            `INSERT INTO customer_issue_events (issue_id, actor_user_id, event_type, message)
             VALUES ($1, $2, 'assignment_changed', $3)`,
            [issueId, session.user.id, body.assignedUserId ? "Issue assigned to a workspace member." : "Issue unassigned."],
          );
        }
        await writeAudit(pool, {
          workspaceId, actorUserId: session.user.id, action: "customer_issue.update",
          resource: "customer_issue", resourceId: issueId,
        });
        sendJson(response, 200, { issue: result.rows[0] });
        return;
      }
      if (request.method !== "POST") {
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }
      const body = await readJson(request);
      const summary = typeof body.summary === "string" ? body.summary.trim() : "";
      const category = typeof body.category === "string" ? body.category.trim() : "";
      const priority = typeof body.priority === "string" ? body.priority : "medium";
      if (summary.length < 3 || summary.length > 5000 || category.length < 2 || category.length > 80) {
        sendJson(response, 400, { error: "Provide a valid issue summary and category." });
        return;
      }
      if (!["low", "medium", "high", "urgent"].includes(priority)) {
        sendJson(response, 400, { error: "Invalid issue priority." });
        return;
      }
      const businessReviewId = body.businessReviewId === undefined || body.businessReviewId === null
        ? ""
        : String(body.businessReviewId);
      let legacyReviewId = body.reviewRecordId === undefined || body.reviewRecordId === null
        ? ""
        : String(body.reviewRecordId);
      if (businessReviewId) {
        const reviewBelongsToWorkspace = await pool.query(
          "SELECT id, legacy_record_id FROM business_reviews WHERE id = $1 AND workspace_id = $2",
          [businessReviewId, workspaceId],
        );
        if (!reviewBelongsToWorkspace.rowCount) {
          sendJson(response, 400, { error: "Choose a review from this workspace." });
          return;
        }
        const linkedLegacyId = reviewBelongsToWorkspace.rows[0].legacy_record_id;
        if (legacyReviewId && String(linkedLegacyId || "") !== legacyReviewId) {
          sendJson(response, 400, { error: "The linked review identifiers do not match." });
          return;
        }
        legacyReviewId = linkedLegacyId ? String(linkedLegacyId) : "";
      }
      if (legacyReviewId) {
        const legacyReview = await pool.query(
          `SELECT 1 FROM portal_records
           WHERE id = $1 AND workspace_id = $2 AND resource = 'reviews'`,
          [legacyReviewId, workspaceId],
        );
        if (!legacyReview.rowCount) {
          sendJson(response, 400, { error: "Choose a legacy review from this workspace." });
          return;
        }
      }
      const assignedUserId = typeof body.assignedUserId === "string" ? body.assignedUserId.trim() : "";
      if (assignedUserId) {
        const member = await pool.query(
          `SELECT 1 FROM workspace_memberships
           WHERE workspace_id = $1 AND user_id = $2 AND status = 'active'`,
          [workspaceId, assignedUserId],
        );
        if (!member.rowCount) {
          sendJson(response, 400, { error: "Choose an active member of this workspace." });
          return;
        }
      }
      const result = await pool.query(
        `INSERT INTO customer_issues
           (workspace_id, review_record_id, business_review_id, reporter_name, summary, category, priority, assigned_user_id, due_at)
         VALUES ($1, NULLIF($2::text, '')::bigint, NULLIF($3::text, '')::bigint, NULLIF($4, ''), $5, $6, $7, NULLIF($8, ''), NULLIF($9, '')::timestamptz)
         RETURNING id, review_record_id, business_review_id, reporter_name, summary, category, priority, status,
                   assigned_user_id, due_at, business_resolved_at, customer_confirmed_at, reopened_at, created_at, updated_at`,
        [
          workspaceId,
          legacyReviewId,
          businessReviewId,
          typeof body.reporterName === "string" ? body.reporterName.trim() : "",
          summary,
          category,
          priority,
          assignedUserId,
          typeof body.dueAt === "string" ? body.dueAt.trim() : "",
        ],
      );
      await pool.query(
        `INSERT INTO customer_issue_events (issue_id, actor_user_id, event_type, message)
         VALUES ($1, $2, 'created', $3)`,
        [result.rows[0].id, session.user.id, "Customer issue created by the business."],
      );
      await writeAudit(pool, {
        workspaceId, actorUserId: session.user.id, action: "customer_issue.create",
        resource: "customer_issue", resourceId: result.rows[0].id,
      });
      await writeWorkspaceNotification(pool, {
        workspaceId, category: "customer_issue", title: "Customer issue created",
        body: summary.slice(0, 250),
        href: `/screens/issue_resolution_details.html?issueId=${encodeURIComponent(result.rows[0].id)}`,
      });
      sendJson(response, 201, { issue: result.rows[0] });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Customer issue request failed:", error.code || error.message);
      sendJson(response, 503, { error: "Customer issue could not be saved." });
    }
    return;
  }

  if (await handleCollectionApi(request, response, pathname, search, {
    pool, getUserSession, requireWorkspaceAccess, requireWorkspacePermission,
    isSameOriginMutation, readJson, sendJson, writeAudit,
  })) return;

  const collectionMatch = pathname.match(/^\/api\/workspaces\/(\d+)\/collection\/(campaigns|invitations|templates|automations)(?:\/(\d+))?$/);
  if (collectionMatch) {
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
        sendJson(response, 401, { error: "Sign in to manage review collection." });
        return;
      }
      const [, workspaceId, resource, recordId] = collectionMatch;
      const workspace = await requireWorkspaceAccess(pool, session.user.id, workspaceId);
      if (!workspace) {
        sendJson(response, 403, { error: "You do not have access to this workspace." });
        return;
      }
      const permission = await requireWorkspacePermission(pool, session.user.id, workspaceId, request.method === "GET" ? "records.read" : "records.write");
      if (!permission) {
        sendJson(response, 403, { error: "You do not have permission for review collection." });
        return;
      }

      if (request.method === "GET") {
        if (recordId) {
          sendJson(response, 405, { error: "Method not allowed." });
          return;
        }
        const queries = {
          campaigns: `SELECT campaign.*,
                        count(invitation.id) AS invitation_count,
                        count(invitation.id) FILTER (WHERE invitation.sent_at IS NOT NULL) AS sent_count,
                        count(invitation.id) FILTER (WHERE invitation.sent_at IS NOT NULL AND invitation.status IN ('delivered','opened','completed')) AS delivered_count,
                        count(invitation.id) FILTER (WHERE invitation.sent_at IS NOT NULL AND invitation.status='completed') AS completed_count
                     FROM review_campaigns campaign
                     LEFT JOIN review_invitations invitation
                       ON invitation.workspace_id=campaign.workspace_id AND invitation.campaign_id=campaign.id
                     WHERE campaign.workspace_id=$1
                     GROUP BY campaign.id ORDER BY campaign.updated_at DESC LIMIT 200`,
          invitations: null,
          templates: `SELECT * FROM message_templates WHERE workspace_id = $1 ORDER BY updated_at DESC LIMIT 200`,
          automations: `SELECT * FROM review_automations WHERE workspace_id = $1 ORDER BY updated_at DESC LIMIT 200`,
        };
        let result;
        if (resource === "invitations") {
          const canReadPrivate = await requireWorkspacePermission(pool, session.user.id, workspaceId, "customers.pii.read");
          if (canReadPrivate) {
            await writeAudit(pool, {
              workspaceId, actorUserId: session.user.id, action: "customer.invitation_contact.read",
              resource: "review_invitation",
            });
          }
          result = await pool.query(
            `SELECT id,campaign_id,order_id,customer_id,product_id,service_id,location_id,
                    channel,customer_name,
                    ${canReadPrivate
    ? "email,phone"
    : "CASE WHEN email IS NULL THEN NULL ELSE left(email,1)||'***@'||split_part(email,'@',2) END AS email, CASE WHEN phone IS NULL THEN NULL ELSE '***'||right(regexp_replace(phone,'\\D','','g'),4) END AS phone"},
                    status,scheduled_at,sent_at,opened_at,completed_at,last_error,created_at,updated_at
             FROM review_invitations WHERE workspace_id=$1 ORDER BY updated_at DESC LIMIT 200`,
            [workspaceId],
          );
        } else {
          result = await pool.query(queries[resource], [workspaceId]);
        }
        sendJson(response, 200, { [resource]: result.rows });
        return;
      }
      if (request.method === "DELETE") {
        if (!recordId) {
          sendJson(response, 400, { error: "A record ID is required for deletion." });
          return;
        }
        if (!await requireWorkspacePermission(pool, session.user.id, workspaceId, "records.delete")) {
          sendJson(response, 403, { error: "You do not have permission to delete this workspace data." });
          return;
        }
        if (resource === "invitations") {
          sendJson(response, 409, { error: "Invitation history is retained for audit and delivery tracking. Cancel an unsent invitation instead." });
          return;
        }
        const table = {
          campaigns: "review_campaigns",
          invitations: "review_invitations",
          templates: "message_templates",
          automations: "review_automations",
        }[resource];
        const deleted = await pool.query(
          `DELETE FROM ${table} WHERE id = $1 AND workspace_id = $2 RETURNING id`,
          [recordId, workspaceId],
        );
        if (!deleted.rowCount) {
          sendJson(response, 404, { error: "Workspace record not found." });
          return;
        }
        await writeAudit(pool, {
          workspaceId, actorUserId: session.user.id, action: `${resource}.delete`,
          resource, resourceId: recordId,
        });
        sendJson(response, 200, { deleted: true });
        return;
      }

      if (request.method === "PATCH") {
        if (!recordId) {
          sendJson(response, 400, { error: "A record ID is required for updates." });
          return;
        }
        const body = await readJson(request);
        const definitions = {
          campaigns: { table: "review_campaigns", statuses: ["draft", "scheduled", "active", "paused", "completed", "cancelled", "archived"] },
          invitations: { table: "review_invitations", statuses: ["draft", "scheduled", "queued", "sending", "sent", "delivered", "opened", "completed", "failed", "opted_out", "cancelled"] },
          templates: { table: "message_templates", statuses: ["draft", "active", "archived"] },
          automations: { table: "review_automations", statuses: ["draft", "active", "paused", "archived"] },
        };
        const definition = definitions[resource];
        if (body.status !== undefined && !definition.statuses.includes(body.status)) {
          sendJson(response, 400, { error: "Workspace record status is invalid." });
          return;
        }
        if (resource === "invitations" && body.status !== undefined &&
            !["draft", "cancelled"].includes(body.status)) {
          sendJson(response, 403, { error: "Only draft and cancellation states can be changed by a workspace member. Delivery, completion and unsubscribe states are system or customer controlled." });
          return;
        }
        if (resource === "invitations" && (body.email !== undefined || body.phone !== undefined)) {
          const current = await pool.query(
            "SELECT status FROM review_invitations WHERE id=$1 AND workspace_id=$2",
            [recordId, workspaceId],
          );
          if (!current.rowCount) {
            sendJson(response, 404, { error: "Workspace record not found." });
            return;
          }
          if (current.rows[0].status !== "draft") {
            sendJson(response, 409, { error: "Contact details cannot be changed after an invitation leaves draft." });
            return;
          }
        }
        if (resource === "automations") {
          if (body.triggerType !== undefined && !reviewAutomationTriggers.has(body.triggerType)) {
            sendJson(response, 400, { error: "Choose an order fulfilled, product delivered or service completed trigger." });
            return;
          }
          if (body.actionType !== undefined && !reviewAutomationActions.has(body.actionType)) {
            sendJson(response, 400, { error: "Review automations can only create an unbiased review invitation." });
            return;
          }
          if (body.config !== undefined) {
            const config = body.config;
            const delay = config?.delayHours ?? 0;
            const followUp = config?.followUpHours ?? 0;
            const maxFollowUps = config?.maxFollowUps ?? 0;
            if (!config || typeof config !== "object" || Array.isArray(config) ||
                !Number.isInteger(delay) || delay < 0 || delay > 720 ||
                !Number.isInteger(followUp) || followUp < 0 || followUp > 720 ||
                !Number.isInteger(maxFollowUps) || maxFollowUps < 0 || maxFollowUps > 2 ||
                !["email", "sms", "whatsapp"].includes(config.channel || "email")) {
              sendJson(response, 400, { error: "Automation delay, follow-up, and channel settings are invalid." });
              return;
            }
          }
          if (resource === "campaigns" && body.status === "active") {
            await assertEntitlement(pool, workspaceId, "campaigns", 1);
          }
          if (resource === "automations" && body.status === "active") {
            await assertEntitlement(pool, workspaceId, "automations", 1);
          }
        }
        const update = {
          campaigns: `UPDATE review_campaigns SET name = COALESCE($3, name), status = COALESCE($4, status), channel = COALESCE($5, channel), audience = COALESCE($6::jsonb, audience), starts_at = COALESCE($7::timestamptz, starts_at), updated_at = now() WHERE id = $1 AND workspace_id = $2 RETURNING *`,
          invitations: `UPDATE review_invitations SET customer_name = COALESCE($3, customer_name), email = COALESCE($4, email), phone = COALESCE($5, phone), status = COALESCE($6, status), updated_at = now() WHERE id = $1 AND workspace_id = $2 AND status IN ('draft','scheduled') RETURNING *`,
          templates: `UPDATE message_templates SET name = COALESCE($3, name), subject = COALESCE($4, subject), body = COALESCE($5, body), status = COALESCE($6, status), updated_at = now() WHERE id = $1 AND workspace_id = $2 RETURNING *`,
          automations: `UPDATE review_automations SET name = COALESCE($3, name), trigger_type = COALESCE($4, trigger_type), action_type = COALESCE($5, action_type), status = COALESCE($6, status), config = COALESCE($7::jsonb, config), updated_at = now() WHERE id = $1 AND workspace_id = $2 RETURNING *`,
        }[resource];
        const values = resource === "campaigns"
          ? [recordId, workspaceId, typeof body.name === "string" ? body.name.trim().slice(0, 160) : null, body.status || null,
            ["email", "whatsapp", "sms"].includes(body.channel) ? body.channel : null,
            Array.isArray(body.audience) ? JSON.stringify(body.audience) : null,
            typeof body.startsAt === "string" && !Number.isNaN(Date.parse(body.startsAt)) ? body.startsAt : null]
          : resource === "invitations"
            ? [recordId, workspaceId, typeof body.customerName === "string" ? body.customerName.trim().slice(0, 160) : null, typeof body.email === "string" ? body.email.trim().toLowerCase().slice(0, 254) : null, typeof body.phone === "string" ? body.phone.trim().slice(0, 40) : null, body.status || null]
            : resource === "templates"
              ? [recordId, workspaceId, typeof body.name === "string" ? body.name.trim().slice(0, 160) : null, typeof body.subject === "string" ? body.subject.trim().slice(0, 500) : null, typeof body.body === "string" ? body.body.trim().slice(0, 10000) : null, body.status || null]
              : [
                recordId, workspaceId,
                typeof body.name === "string" ? body.name.trim().slice(0, 160) : null,
                typeof body.triggerType === "string" ? body.triggerType.trim().slice(0, 80) : null,
                typeof body.actionType === "string" ? body.actionType.trim().slice(0, 80) : null,
                body.status || null,
                body.config && typeof body.config === "object" && !Array.isArray(body.config) ? JSON.stringify(body.config) : null,
              ];
        const updated = await pool.query(update, values);
        if (!updated.rowCount) {
          sendJson(response, 404, { error: "Workspace record not found." });
          return;
        }
        await writeAudit(pool, {
          workspaceId, actorUserId: session.user.id, action: `${resource}.update`,
          resource, resourceId: recordId,
        });
        sendJson(response, 200, { [resource]: updated.rows[0] });
        return;
      }

      if (request.method !== "POST" || recordId) {
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }

      const body = await readJson(request);
      let result;
      if (resource === "campaigns") {
        const name = typeof body.name === "string" ? body.name.trim() : "";
        const channel = body.channel || "email";
        const audience = Array.isArray(body.audience) ? body.audience : [];
        const startsAt = typeof body.startsAt === "string" ? body.startsAt : "";
        const status = startsAt && !Number.isNaN(Date.parse(startsAt)) && Date.parse(startsAt) > Date.now()
          ? "scheduled" : "draft";
        if (name.length < 2 || name.length > 160 || !["email", "sms", "whatsapp"].includes(channel) || audience.length > 10000 ||
            (startsAt && Number.isNaN(Date.parse(startsAt)))) {
          sendJson(response, 400, { error: "Provide a valid campaign name, channel, audience and schedule." });
          return;
        }
        await assertEntitlement(pool, workspaceId, "campaigns", 1);
        result = await pool.query(
          `INSERT INTO review_campaigns
            (workspace_id, name, status, channel, starts_at, ends_at, settings, audience)
           VALUES ($1,$2,$3,$4,NULLIF($5,'')::timestamptz,NULLIF($6,'')::timestamptz,$7::jsonb,$8::jsonb)
           RETURNING *`,
          [
            workspaceId,
            name,
            status,
            channel,
            startsAt,
            typeof body.endsAt === "string" ? body.endsAt : "",
            JSON.stringify(body.settings && typeof body.settings === "object" ? body.settings : {}),
            JSON.stringify(audience),
          ],
        );
      } else if (resource === "invitations") {
        await assertEntitlement(pool, workspaceId, "monthly_review_invitations", 1);
        const channel = typeof body.channel === "string" ? body.channel : "";
        if (!["email", "whatsapp", "sms"].includes(channel)) {
          sendJson(response, 400, { error: "Choose email, WhatsApp or SMS." });
          return;
        }
        const customerId = Number.isSafeInteger(Number(body.customerId)) && Number(body.customerId) > 0
          ? Number(body.customerId) : null;
        const orderId = Number.isSafeInteger(Number(body.orderId)) && Number(body.orderId) > 0
          ? Number(body.orderId) : null;
        let customer = null;
        if (orderId) {
          const order = await pool.query(
            `SELECT customer.id AS customer_id
             FROM business_orders order_record
             JOIN business_customers customer
               ON customer.workspace_id=order_record.workspace_id AND customer.id=order_record.customer_id
             WHERE order_record.workspace_id=$1 AND order_record.id=$2
               AND order_record.status IN ('confirmed','fulfilled') AND customer.erased_at IS NULL`,
            [workspaceId, orderId],
          );
          if (!order.rowCount || (customerId && Number(order.rows[0].customer_id) !== customerId)) {
            sendJson(response, 400, { error: "Select a confirmed order and its associated customer." });
            return;
          }
          customer = { id: order.rows[0].customer_id };
        }
        const resolvedCustomerId = customerId || customer?.id || null;
        if (resolvedCustomerId) {
          const found = await pool.query(
            `SELECT id, name, email, phone, consent_status
             FROM business_customers
             WHERE workspace_id=$1 AND id=$2 AND erased_at IS NULL`,
            [workspaceId, resolvedCustomerId],
          );
          if (!found.rowCount) {
            sendJson(response, 404, { error: "Customer not found in this workspace." });
            return;
          }
          customer = found.rows[0];
        }
        const rawEmail = typeof body.email === "string" ? body.email.trim() : "";
        const rawPhone = typeof body.phone === "string" ? body.phone.trim() : "";
        const email = channel === "email" ? normalizeEmail(rawEmail || customer?.email) : null;
        const phone = channel !== "email" ? normalizePhone(rawPhone || customer?.phone) : null;
        const recipient = email || phone;
        if (!recipient || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
          sendJson(response, 400, { error: channel === "email" ? "Provide a valid email address." : "Provide a valid phone number in international format." });
          return;
        }
        if (customer?.consent_status === "opted_out") {
          sendJson(response, 409, { error: "This customer has opted out of review invitations." });
          return;
        }
        const contactHash = crypto.createHash("sha256").update(`${channel}:${recipient.toLowerCase()}`).digest("hex");
        const consent = await pool.query(
          `SELECT consent_status FROM review_channel_consents
           WHERE workspace_id=$1 AND channel=$2 AND contact_hash=$3`,
          [workspaceId, channel, contactHash],
        );
        if (consent.rows[0]?.consent_status === "opted_out") {
          sendJson(response, 409, { error: "This contact has opted out of this invitation channel." });
          return;
        }
        const hasConsent = consent.rows[0]?.consent_status === "opted_in" ||
          customer?.consent_status === "opted_in" || body.consentConfirmed === true;
        if (!hasConsent) {
          sendJson(response, 400, { error: "Record the customer's explicit consent before sending a review invitation." });
          return;
        }
        const frequency = await pool.query(
          `SELECT 1 FROM review_invitations
           WHERE workspace_id=$1 AND contact_hash=$2 AND channel=$3
             AND created_at >= now() - interval '30 days'
             AND status NOT IN ('failed', 'cancelled', 'opted_out')
           LIMIT 1`,
          [workspaceId, contactHash, channel],
        );
        if (frequency.rowCount) {
          sendJson(response, 409, { error: "An invitation was already created for this contact and channel within the last 30 days." });
          return;
        }
        const campaignId = body.campaignId ? Number(body.campaignId) : null;
        if (campaignId && (!Number.isSafeInteger(campaignId) || campaignId < 1 ||
          !(await pool.query("SELECT 1 FROM review_campaigns WHERE workspace_id=$1 AND id=$2", [workspaceId, campaignId])).rowCount)) {
          sendJson(response, 400, { error: "Campaign not found in this workspace." });
          return;
        }
        const templateId = body.templateId ? Number(body.templateId) : null;
        let template = null;
        if (templateId) {
          const found = await pool.query(
            "SELECT id, channel, subject, body FROM message_templates WHERE workspace_id=$1 AND id=$2 AND status='active'",
            [workspaceId, templateId],
          );
          if (!found.rowCount || found.rows[0].channel !== channel) {
            sendJson(response, 400, { error: "Choose an active template for the selected channel." });
            return;
          }
          template = found.rows[0];
        }
        const messageBody = typeof body.message === "string" ? body.message.trim() : template?.body || "";
        const subject = typeof body.subject === "string" ? body.subject.trim() : template?.subject || "Share your honest experience";
        if (!messageBody || messageBody.length > 10000 || subject.length > 500) {
          sendJson(response, 400, { error: "Provide a message under 10,000 characters and a subject under 500 characters." });
          return;
        }
        const customerName = (typeof body.customerName === "string" ? body.customerName.trim() : customer?.name || "").slice(0, 160);
        const reviewToken = crypto.randomBytes(24).toString("base64url");
        const unsubscribeToken = crypto.randomBytes(24).toString("base64url");
        const canEncryptTokens = Boolean(process.env.INVITATION_TOKEN_ENCRYPTION_KEY);
        const tokenCiphertext = canEncryptTokens ? sealToken(reviewToken) : null;
        const unsubscribeTokenCiphertext = canEncryptTokens ? sealToken(unsubscribeToken) : null;
        const status = body.send === true && providerStatus()[channel]?.configured
          ? (body.scheduledAt && Date.parse(body.scheduledAt) > Date.now() ? "scheduled" : "queued")
          : "draft";
        const scheduledAt = typeof body.scheduledAt === "string" && !Number.isNaN(Date.parse(body.scheduledAt))
          ? new Date(body.scheduledAt) : null;
        const origin = process.env.PUBLIC_APP_URL || request.headers.origin ||
          `${request.socket.encrypted ? "https" : "http"}://${request.headers.host}`;
        const reviewUrl = new URL("/write-a-review", origin);
        reviewUrl.searchParams.set("token", reviewToken);
        result = await withDatabaseTransaction(pool, async (client) => {
          await client.query(
            "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
            [`${workspaceId}:${channel}:${contactHash}`],
          );
          const currentConsent = await client.query(
            `SELECT consent_status FROM review_channel_consents
             WHERE workspace_id=$1 AND channel=$2 AND contact_hash=$3 FOR UPDATE`,
            [workspaceId, channel, contactHash],
          );
          if (currentConsent.rows[0]?.consent_status === "opted_out") {
            throw Object.assign(new Error("This contact has opted out of this invitation channel."), { status: 409 });
          }
          if (!currentConsent.rowCount) {
            await client.query(
              `INSERT INTO review_channel_consents
                (workspace_id, channel, contact_hash, consent_status, consent_source, recorded_by)
               VALUES ($1,$2,$3,'opted_in',$4,$5)
               ON CONFLICT (workspace_id, channel, contact_hash) DO NOTHING`,
              [workspaceId, channel, contactHash,
                customer?.consent_status === "opted_in" ? "customer_record" : "business_confirmation",
                session.user.id],
            );
          }
          const locationId = body.locationId ? Number(body.locationId) : null;
          const productId = body.productId ? Number(body.productId) : null;
          const serviceId = body.serviceId ? Number(body.serviceId) : null;
          const inserted = await client.query(
            `INSERT INTO review_invitations
              (workspace_id, campaign_id, customer_name, email, phone, status, scheduled_at,
               customer_id, order_id, product_id, service_id, location_id, channel, template_id,
               token_hash, token_ciphertext, unsubscribe_token_hash, unsubscribe_token_ciphertext,
               contact_hash, consent_recorded_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,now())
             RETURNING id, campaign_id, customer_name, email, phone, status, channel, scheduled_at,
                       sent_at, created_at, updated_at, order_id, customer_id, product_id, service_id, location_id`,
            [workspaceId, campaignId, customerName || null, email, phone, status, scheduledAt,
              resolvedCustomerId, orderId, productId, serviceId, locationId, channel, templateId,
              tokenDigest(reviewToken), tokenCiphertext, tokenDigest(unsubscribeToken),
              unsubscribeTokenCiphertext, contactHash],
          );
          const invitation = inserted.rows[0];
          if (status === "queued" || status === "scheduled") {
            const readyMessage = messageBody
              .replace(/\{\{\s*customer_name\s*\}\}/g, customerName || "there");
            const job = await client.query(
              `INSERT INTO review_message_jobs
                (workspace_id, invitation_id, job_type, status, due_at, idempotency_key, payload)
               VALUES ($1,$2,'invitation','queued',COALESCE($3,now()),$4,$5::jsonb)
               RETURNING id`,
              [workspaceId, invitation.id, scheduledAt, `invitation:${invitation.id}`,
                JSON.stringify({ subject, body: readyMessage })],
            );
            await client.query(
              `INSERT INTO review_message_events (workspace_id, invitation_id, job_id, event_type)
               VALUES ($1,$2,$3,'queued')`,
              [workspaceId, invitation.id, job.rows[0].id],
            );
          }
          await writeAudit(client, {
            workspaceId, actorUserId: session.user.id, action: "review_invitation.create",
            resource: "review_invitation", resourceId: invitation.id,
            metadata: { channel, customerId: resolvedCustomerId, orderId, queued: status === "queued" || status === "scheduled" },
          });
          return invitation;
        });
        await recordUsage(pool, {
          workspaceId,
          featureKey: "monthly_review_invitations",
          quantity: 1,
          idempotencyKey: `invitation:${result.id}`,
          resourceType: "review_invitation",
          resourceId: String(result.id),
          actorUserId: session.user.id,
        });
        sendJson(response, 201, {
          invitation: result,
          reviewUrl: reviewUrl.toString(),
          delivery: status === "queued" || status === "scheduled"
            ? status
            : body.send === true
              ? "not_configured"
              : "draft",
          providers: providerStatus(),
        });
        return;
      } else if (resource === "templates") {
        const name = typeof body.name === "string" ? body.name.trim() : "";
        const channel = typeof body.channel === "string" ? body.channel : "";
        const templateBody = typeof body.body === "string" ? body.body.trim() : "";
        if (name.length < 2 || name.length > 160 || !["email", "sms", "whatsapp"].includes(channel) || !templateBody || templateBody.length > 10000) {
          sendJson(response, 400, { error: "Provide a valid template name, channel and body." });
          return;
        }
        result = await pool.query(
          `INSERT INTO message_templates (workspace_id, name, channel, subject, body)
           VALUES ($1, $2, $3, NULLIF($4, ''), $5)
           RETURNING *`,
          [
            workspaceId,
            name,
            channel,
            typeof body.subject === "string" ? body.subject.trim() : "",
            templateBody,
          ],
        );
      } else {
        const name = typeof body.name === "string" ? body.name.trim() : "";
        const triggerType = typeof body.triggerType === "string" ? body.triggerType.trim() : "";
        const actionType = typeof body.actionType === "string" ? body.actionType.trim() : "";
        const config = body.config && typeof body.config === "object" && !Array.isArray(body.config) ? body.config : {};
        const delay = config.delayHours ?? 0;
        const followUp = config.followUpHours ?? 0;
        const maxFollowUps = config.maxFollowUps ?? 0;
        const channel = config.channel || "email";
        const templateId = config.templateId ? Number(config.templateId) : null;
        if (name.length < 2 || name.length > 160 || !reviewAutomationTriggers.has(triggerType) ||
            !reviewAutomationActions.has(actionType) ||
            !Number.isInteger(delay) || delay < 0 || delay > 720 ||
            !Number.isInteger(followUp) || followUp < 0 || followUp > 720 ||
            !Number.isInteger(maxFollowUps) || maxFollowUps < 0 || maxFollowUps > 2 ||
            !["email", "sms", "whatsapp"].includes(channel) ||
            (templateId !== null && (!Number.isSafeInteger(templateId) || templateId < 1))) {
          sendJson(response, 400, { error: "Provide a valid automation name, supported trigger, invitation action, channel and delay settings." });
          return;
        }
        if (templateId) {
          const template = await pool.query(
            "SELECT 1 FROM message_templates WHERE workspace_id=$1 AND id=$2 AND channel=$3 AND status='active'",
            [workspaceId, templateId, channel],
          );
          if (!template.rowCount) {
            sendJson(response, 400, { error: "Choose an active template for the configured channel." });
            return;
          }
        }
        await assertEntitlement(pool, workspaceId, "automations", 1);
        result = await pool.query(
          `INSERT INTO review_automations (workspace_id, name, trigger_type, action_type, config)
           VALUES ($1, $2, $3, $4, $5::jsonb)
           RETURNING *`,
          [
            workspaceId,
            name,
            triggerType,
            actionType,
            JSON.stringify({ delayHours: delay, followUpHours: followUp, maxFollowUps, channel, templateId }),
          ],
        );
      }
      sendJson(response, 201, { [resource]: result.rows[0] });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Review collection request failed:", error.code || error.message);
      sendJson(response, 503, { error: "Review collection data could not be saved." });
    }
    return;
  }

  if (await handleCatalogRequest(request, response, {
    pool, getUserSession, requireWorkspaceAccess, requireWorkspacePermission,
    writeAudit, writeWorkspaceNotification, isSameOriginMutation, readJson,
    assertEntitlement,
    logger: console.error,
  })) return;

  const intelligenceMatch = pathname.match(
    /^\/api\/workspaces\/(\d+)\/intelligence\/(analytics|snapshots|reports|ai)(?:\/(\d+)\/export\.(csv|pdf))?$/,
  );
  if (intelligenceMatch) {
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
        sendJson(response, 401, { error: "Sign in to access business intelligence." });
        return;
      }
      const [, workspaceId, resource, reportId, exportFormat] = intelligenceMatch;
      const workspace = await requireWorkspaceAccess(pool, session.user.id, workspaceId);
      if (!workspace) {
        sendJson(response, 403, { error: "You do not have access to this workspace." });
        return;
      }
      const permission = await requireWorkspacePermission(pool, session.user.id, workspaceId, request.method === "GET" ? "records.read" : "records.write");
      if (!permission) {
        sendJson(response, 403, { error: "You do not have permission for business intelligence." });
        return;
      }
      if (request.method === "GET") {
        if (resource === "analytics") {
          const url = new URL(request.url, "http://localhost");
          const analytics = await getAnalyticsData(pool, workspaceId, url.searchParams);
          if (url.searchParams.get("format") === "csv") {
            await assertEntitlement(pool, workspaceId, "report_exports", 1);
            await recordUsage(pool, {
              workspaceId,
              featureKey: "report_exports",
              quantity: 1,
              idempotencyKey: `analytics-export:${workspaceId}:${url.searchParams.toString()}:${new Date().toISOString().slice(0,13)}`,
              resourceType: "analytics_export",
              actorUserId: session.user.id,
            });
            const name = `verity-analytics-${analytics.period.from.slice(0, 10)}-${analytics.period.to.slice(0, 10)}.csv`;
            response.writeHead(200, {
              "Content-Type": "text/csv; charset=utf-8",
              "Content-Disposition": `attachment; filename="${name}"`,
              "Cache-Control": "no-store",
              "X-Content-Type-Options": "nosniff",
            });
            response.end(toCsv({ name: "Reputation analytics", reportType: "reputation", data: analytics }));
            return;
          }
          sendJson(response, 200, { analytics });
          return;
        }
        if (resource === "ai") {
          sendJson(response, 200, {
            enabled: false,
            status: "not_configured",
            message: "AI insights are disabled until an authorized provider is configured.",
          });
          return;
        }
        if (resource === "reports" && reportId && exportFormat) {
          await assertEntitlement(pool, workspaceId, "report_exports", 1);
          const found = await pool.query(
            "SELECT id, name, report_type, status, output, created_at FROM business_reports WHERE workspace_id=$1 AND id=$2",
            [workspaceId, reportId],
          );
          if (!found.rowCount || found.rows[0].status !== "completed" || !found.rows[0].output) {
            sendJson(response, 404, { error: "Completed report not found in this workspace." });
            return;
          }
          const report = { ...found.rows[0], ...(found.rows[0].output || {}) };
          const body = exportFormat === "pdf" ? toPdf(report) : toCsv(report);
          await recordUsage(pool, {
            workspaceId,
            featureKey: "report_exports",
            quantity: 1,
            idempotencyKey: `report-export:${reportId}:${exportFormat}`,
            resourceType: "business_report",
            resourceId: String(reportId),
            actorUserId: session.user.id,
          });
          const contentType = exportFormat === "pdf" ? "application/pdf" : "text/csv; charset=utf-8";
          const extension = exportFormat;
          const safeName = report.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "report";
          response.writeHead(200, {
            "Content-Type": contentType,
            "Content-Disposition": `attachment; filename="${safeName}.${extension}"`,
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
          });
          response.end(body);
          return;
        }
        if (resource === "reports" && reportId) {
          sendJson(response, 405, { error: "Method not allowed." });
          return;
        }
        const table = resource === "snapshots" ? "analytics_snapshots" : "business_reports";
        const order = resource === "snapshots" ? "period_start DESC" : "updated_at DESC";
        const result = await pool.query(
          resource === "reports"
            ? `SELECT id, name, report_type, status, parameters, created_at, updated_at
               FROM business_reports WHERE workspace_id = $1 ORDER BY ${order} LIMIT 200`
            : `SELECT * FROM ${table} WHERE workspace_id = $1 ORDER BY ${order} LIMIT 200`,
          [workspaceId],
        );
        sendJson(response, 200, { [resource]: result.rows });
        return;
      }
      if (request.method !== "POST") {
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }
      const body = await readJson(request);
      if (resource === "reports") {
        const name = typeof body.name === "string" ? body.name.trim() : "";
        const reportType = typeof body.reportType === "string" ? body.reportType.trim() : "";
        const supportedTypes = new Set([
          "reputation", "sentiment", "product", "service", "location",
          "issues", "collection", "competitors",
        ]);
        if (name.length < 2 || name.length > 160 || !supportedTypes.has(reportType)) {
          sendJson(response, 400, { error: "Provide a valid report name and supported report type." });
          return;
        }
        const parameters = body.parameters && typeof body.parameters === "object" && !Array.isArray(body.parameters)
          ? body.parameters
          : {};
        const query = new URLSearchParams();
        for (const [key, value] of Object.entries(parameters)) {
          if (["from", "to", "compareFrom", "compareTo", "locationId", "productId", "serviceId"].includes(key) &&
              (typeof value === "string" || typeof value === "number")) {
            query.set(key, String(value));
          }
        }
        const data = await getAnalyticsData(pool, workspaceId, query);
        const output = {
          reportType,
          generatedAt: new Date().toISOString(),
          period: data.period,
          filters: data.filters,
          data: reportDataForType(reportType, data),
        };
        const saved = await pool.query(
          `INSERT INTO business_reports (workspace_id, name, report_type, status, parameters, output)
           VALUES ($1, $2, $3, 'completed', $4::jsonb, $5::jsonb)
           RETURNING id, name, report_type, status, parameters, created_at, updated_at`,
          [workspaceId, name, reportType, JSON.stringify(parameters), JSON.stringify(output)],
        );
        await writeAudit(pool, {
          workspaceId,
          actorUserId: session.user.id,
          action: "analytics.report.create",
          resource: "business_report",
          resourceId: saved.rows[0].id,
          metadata: { reportType },
        });
        sendJson(response, 201, { report: saved.rows[0] });
        return;
      }
      if (resource === "snapshots") {
        const metricKey = typeof body.metricKey === "string" ? body.metricKey.trim() : "";
        if (!metricKey || metricKey.length > 120 || !body.periodStart || !body.periodEnd || body.value === undefined) {
          sendJson(response, 400, { error: "Provide metric, period and value." });
          return;
        }
        const result = await pool.query(
          `INSERT INTO analytics_snapshots
             (workspace_id, metric_key, period_start, period_end, value, source)
           VALUES ($1, $2, $3::timestamptz, $4::timestamptz, $5::jsonb, COALESCE(NULLIF($6, ''), 'import'))
           RETURNING *`,
          [
            workspaceId,
            metricKey,
            body.periodStart,
            body.periodEnd,
            JSON.stringify(body.value),
            typeof body.source === "string" ? body.source : "",
          ],
        );
        sendJson(response, 201, { snapshot: result.rows[0] });
        return;
      }
      if (resource !== "ai") {
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }
      const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
      if (!prompt || prompt.length > 10000) {
        sendJson(response, 400, { error: "Prompt must be between 1 and 10,000 characters." });
        return;
      }
      const result = await pool.query(
        `INSERT INTO ai_assistant_requests
           (workspace_id, actor_user_id, prompt, status)
         VALUES ($1, $2, $3, 'not_configured')
         RETURNING id, prompt, status, created_at`,
        [workspaceId, session.user.id, prompt],
      );
      sendJson(response, 503, { request: result.rows[0], error: "AI assistant provider is not configured." });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Business intelligence request failed:", error.code || error.message);
      sendJson(response, 503, { error: "Business intelligence request could not be saved." });
    }
    return;
  }

  const integrationsMatch = pathname.match(/^\/api\/workspaces\/(\d+)\/integrations\/(connections|webhooks)$/);
  if (integrationsMatch) {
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
        sendJson(response, 401, { error: "Sign in to manage integrations." });
        return;
      }
      const [, workspaceId, resource] = integrationsMatch;
      const workspace = await requireWorkspaceAccess(pool, session.user.id, workspaceId);
      if (!workspace) {
        sendJson(response, 403, { error: "You do not have access to this workspace." });
        return;
      }
      const permission = await requireWorkspacePermission(pool, session.user.id, workspaceId, request.method === "GET" ? "records.read" : "records.write");
      if (!permission) {
        sendJson(response, 403, { error: "You do not have permission for integrations." });
        return;
      }
      if (request.method === "GET") {
        const table = resource === "connections" ? "integration_connections" : "webhook_endpoints";
        const result = await pool.query(
          `SELECT * FROM ${table} WHERE workspace_id = $1 ORDER BY updated_at DESC LIMIT 200`,
          [workspaceId],
        );
        sendJson(response, 200, { [resource]: result.rows });
        return;
      }
      if (request.method !== "POST") {
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }
      const body = await readJson(request);
      if (resource === "connections") {
        const provider = typeof body.provider === "string" ? body.provider.trim() : "";
        if (!provider || provider.length > 80) {
          sendJson(response, 400, { error: "Provide a valid integration provider." });
          return;
        }
        if (["secret", "token", "password", "apiKey", "api_key"].some((key) => key in body)) {
          sendJson(response, 400, { error: "Credentials must be stored in the secret manager, not in integration configuration." });
          return;
        }
        const result = await pool.query(
          `INSERT INTO integration_connections
             (workspace_id, provider, status, config, credential_secret_ref)
           VALUES ($1, $2, 'configured', $3::jsonb, NULLIF($4, ''))
           RETURNING *`,
          [
            workspaceId,
            provider,
            JSON.stringify(body.config && typeof body.config === "object" ? body.config : {}),
            typeof body.credentialSecretRef === "string" ? body.credentialSecretRef.trim() : "",
          ],
        );
        sendJson(response, 201, { connection: result.rows[0] });
        return;
      }
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const url = typeof body.url === "string" ? body.url.trim() : "";
      if (name.length < 2 || name.length > 160 || url.length < 8 || url.length > 2048) {
        sendJson(response, 400, { error: "Provide a valid webhook name and URL." });
        return;
      }
      const events = Array.isArray(body.events) ? body.events : [];
      const result = await pool.query(
        `INSERT INTO webhook_endpoints
           (workspace_id, name, url, events, signing_secret_ref)
         VALUES ($1, $2, $3, $4::jsonb, NULLIF($5, ''))
         RETURNING *`,
        [
          workspaceId,
          name,
          url,
          JSON.stringify(events),
          typeof body.signingSecretRef === "string" ? body.signingSecretRef.trim() : "",
        ],
      );
      sendJson(response, 201, { webhook: result.rows[0] });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Integration request failed:", error.code || error.message);
      sendJson(response, 503, { error: "Integration data could not be saved." });
    }
    return;
  }

  const widgetsMatch = pathname.match(
    /^\/api\/workspaces\/(\d+)\/widgets\/(options|preview|definitions|installations)(?:\/(\d+)(?:\/(publish|duplicate|analytics|rotate-token))?)?$/,
  );
  if (widgetsMatch) {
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
        sendJson(response, 401, { error: "Sign in to manage widgets." });
        return;
      }
      const [, workspaceId, resource, resourceId, action] = widgetsMatch;
      const workspace = await requireWorkspaceAccess(pool, session.user.id, workspaceId);
      if (!workspace) {
        sendJson(response, 403, { error: "You do not have access to this workspace." });
        return;
      }
      const readOnly = request.method === "GET" || resource === "preview";
      const permission = await requireWorkspacePermission(
        pool,
        session.user.id,
        workspaceId,
        readOnly ? "records.read" : "records.write",
      );
      if (!permission) {
        sendJson(response, 403, { error: "You do not have permission for widgets." });
        return;
      }
      if (request.method === "GET") {
        if (resource === "options") {
          sendJson(response, 200, await getWidgetOptions(pool, workspaceId));
          return;
        }
        if (resource === "definitions" && resourceId && action === "analytics") {
          const widget = await pool.query(
            "SELECT id FROM business_widgets WHERE id = $1 AND workspace_id = $2",
            [resourceId, workspaceId],
          );
          if (!widget.rowCount) {
            sendJson(response, 404, { error: "Widget not found in this workspace." });
            return;
          }
          const events = await pool.query(
            `SELECT event_type, count(*)::int AS count
             FROM widget_events
             WHERE workspace_id = $1 AND widget_id = $2
               AND occurred_at >= now() - interval '30 days'
             GROUP BY event_type ORDER BY event_type`,
            [workspaceId, resourceId],
          );
          sendJson(response, 200, { events: events.rows, period: "30d" });
          return;
        }
        if (resourceId && resource === "definitions") {
          const result = await pool.query(
            `SELECT * FROM business_widgets WHERE workspace_id = $1 AND id = $2`,
            [workspaceId, resourceId],
          );
          if (!result.rowCount) {
            sendJson(response, 404, { error: "Widget not found in this workspace." });
            return;
          }
          sendJson(response, 200, { widget: result.rows[0] });
          return;
        }
        if (resource === "definitions") {
          const result = await pool.query(
            `SELECT w.*,
               (SELECT count(*)::int FROM widget_installations i
                WHERE i.workspace_id = w.workspace_id AND i.widget_id = w.id AND i.status <> 'disabled') AS installation_count,
               (SELECT count(*)::int FROM widget_events e
                WHERE e.workspace_id = w.workspace_id AND e.widget_id = w.id
                  AND e.event_type = 'impression' AND e.occurred_at >= now() - interval '30 days') AS impressions_30d
             FROM business_widgets w
             WHERE w.workspace_id = $1
             ORDER BY w.updated_at DESC, w.id DESC LIMIT 200`,
            [workspaceId],
          );
          sendJson(response, 200, { definitions: result.rows });
          return;
        }
        if (resource === "installations") {
          const result = await pool.query(
            `SELECT i.id, i.workspace_id, i.widget_id, i.domain, i.status, i.last_seen_at,
                    i.verified_at, i.created_at, i.updated_at, w.name AS widget_name,
                    COALESCE(events.impressions, 0)::int AS impressions_30d,
                    COALESCE(events.interactions, 0)::int AS interactions_30d,
                    events.last_activity_at
             FROM widget_installations i
             JOIN business_widgets w ON w.workspace_id = i.workspace_id AND w.id = i.widget_id
             LEFT JOIN LATERAL (
               SELECT count(*) FILTER (WHERE event_type = 'impression') AS impressions,
                      count(*) FILTER (WHERE event_type <> 'impression') AS interactions,
                      max(occurred_at) AS last_activity_at
               FROM widget_events e
               WHERE e.workspace_id = i.workspace_id AND e.installation_id = i.id
                 AND e.occurred_at >= now() - interval '30 days'
             ) events ON true
             WHERE i.workspace_id = $1
             ORDER BY i.updated_at DESC, i.id DESC LIMIT 200`,
            [workspaceId],
          );
          sendJson(response, 200, { installations: result.rows });
          return;
        }
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }

      if (request.method === "POST" && resource === "preview") {
        const body = await readJson(request);
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          sendJson(response, 400, { error: "Preview request must be an object." });
          return;
        }
        const widgetType = typeof body.widgetType === "string" ? body.widgetType : "";
        const configuration = normalizeWidgetConfiguration(widgetType, body.configuration);
        const preview = await getWidgetContent(pool, workspaceId, widgetType, configuration, getApplicationBaseUrl(request));
        sendJson(response, 200, { preview });
        return;
      }

      if (resource === "definitions" && !resourceId && request.method === "POST") {
        const body = await readJson(request);
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          sendJson(response, 400, { error: "Widget definition must be an object." });
          return;
        }
        const widgetType = typeof body.widgetType === "string" ? body.widgetType.trim() : "";
        if (body.configuration !== undefined &&
            (!body.configuration || typeof body.configuration !== "object" || Array.isArray(body.configuration))) {
          sendJson(response, 400, { error: "Widget configuration must be an object." });
          return;
        }
        const configurationInput = body.configuration || {};
        const name = typeof body.name === "string" ? body.name.trim() : configurationInput.name;
        if (typeof name !== "string" || name.length < 2 || name.length > 160 || !WIDGET_TYPES.includes(widgetType)) {
          sendJson(response, 400, { error: "Provide a valid widget name and supported type." });
          return;
        }
        const configuration = normalizeWidgetConfiguration(widgetType, { ...configurationInput, name });
        await assertEntitlement(pool, workspaceId, "widgets", 1);
        const result = await pool.query(
          `INSERT INTO business_widgets
             (workspace_id, name, widget_type, configuration, created_by, updated_by)
           VALUES ($1, $2, $3, $4::jsonb, $5, $5)
           RETURNING *`,
          [workspaceId, name, widgetType, JSON.stringify(configuration), session.user.id],
        );
        await writeAudit(pool, {
          workspaceId,
          actorUserId: session.user.id,
          action: "widget.create",
          resource: "business_widget",
          resourceId: result.rows[0].id,
          metadata: { widgetType },
        });
        sendJson(response, 201, { widget: result.rows[0] });
        return;
      }

      if (resource === "definitions" && resourceId && action === "publish" && request.method === "POST") {
        const secret = process.env.WIDGET_SIGNING_SECRET;
        if (!secret || secret.length < 32) {
          sendJson(response, 503, { error: "Set WIDGET_SIGNING_SECRET (at least 32 characters) before publishing widgets." });
          return;
        }
        const widget = await pool.query(
          "SELECT * FROM business_widgets WHERE workspace_id = $1 AND id = $2",
          [workspaceId, resourceId],
        );
        if (!widget.rowCount) {
          sendJson(response, 404, { error: "Widget not found in this workspace." });
          return;
        }
        const current = widget.rows[0];
        const configuration = normalizeWidgetConfiguration(current.widget_type, current.configuration);
        const options = await getWidgetOptions(pool, workspaceId);
        const availability = options.types.find((item) => item.type === current.widget_type);
        if (!availability?.available) {
          sendJson(response, 409, { error: availability?.reason || "This widget type is not available for this workspace." });
          return;
        }
        const content = await getWidgetContent(
          pool,
          workspaceId,
          current.widget_type,
          configuration,
          getApplicationBaseUrl(request),
        );
        const contentAvailable = current.widget_type === "write_review_button"
          ? Boolean(content.reviewUrl)
          : current.widget_type === "customer_qa"
            ? content.questions.length > 0
            : current.widget_type === "experience_summary"
              ? content.experienceDimensions.length > 0
              : content.reviews.length > 0;
        if (!contentAvailable) {
          sendJson(response, 409, { error: "No eligible public data is available for this widget configuration." });
          return;
        }
        const result = await pool.query(
          `UPDATE business_widgets
           SET configuration = $3::jsonb, status = 'published',
               published_at = COALESCE(published_at, now()), updated_by = $4, updated_at = now()
           WHERE workspace_id = $1 AND id = $2
           RETURNING *`,
          [workspaceId, resourceId, JSON.stringify(configuration), session.user.id],
        );
        await writeAudit(pool, {
          workspaceId,
          actorUserId: session.user.id,
          action: "widget.publish",
          resource: "business_widget",
          resourceId,
          metadata: { widgetType: current.widget_type },
        });
        sendJson(response, 200, { widget: result.rows[0], signature: getWidgetSignature(secret, workspaceId, resourceId) });
        return;
      }

      if (resource === "definitions" && resourceId && action === "duplicate" && request.method === "POST") {
        const body = await readJson(request);
        const source = await pool.query(
          "SELECT * FROM business_widgets WHERE workspace_id = $1 AND id = $2",
          [workspaceId, resourceId],
        );
        if (!source.rowCount) {
          sendJson(response, 404, { error: "Widget not found in this workspace." });
          return;
        }
        const requestedName = typeof body.name === "string" ? body.name.trim() : `${source.rows[0].name} copy`;
        if (requestedName.length < 2 || requestedName.length > 160) {
          sendJson(response, 400, { error: "Widget name must be between 2 and 160 characters." });
          return;
        }
        const result = await pool.query(
          `INSERT INTO business_widgets
             (workspace_id, name, widget_type, configuration, created_by, updated_by)
           VALUES ($1, $2, $3, $4::jsonb, $5, $5) RETURNING *`,
          [workspaceId, requestedName, source.rows[0].widget_type, JSON.stringify(source.rows[0].configuration), session.user.id],
        );
        await writeAudit(pool, {
          workspaceId,
          actorUserId: session.user.id,
          action: "widget.duplicate",
          resource: "business_widget",
          resourceId: result.rows[0].id,
          metadata: { sourceWidgetId: resourceId },
        });
        sendJson(response, 201, { widget: result.rows[0] });
        return;
      }

      if (resource === "definitions" && resourceId && ["PATCH", "DELETE"].includes(request.method)) {
        const body = request.method === "PATCH" ? await readJson(request) : {};
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          sendJson(response, 400, { error: "Widget update must be an object." });
          return;
        }
        const current = await pool.query(
          "SELECT * FROM business_widgets WHERE workspace_id = $1 AND id = $2",
          [workspaceId, resourceId],
        );
        if (!current.rowCount) {
          sendJson(response, 404, { error: "Widget not found in this workspace." });
          return;
        }
        if (body.status && !["draft", "disabled", "archived"].includes(body.status)) {
          sendJson(response, 400, { error: "Use the publish action to publish a widget." });
          return;
        }
        let name = current.rows[0].name;
        let widgetType = current.rows[0].widget_type;
        let configuration = current.rows[0].configuration;
        if (request.method === "PATCH") {
          if (body.name !== undefined) name = typeof body.name === "string" ? body.name.trim() : "";
          if (body.widgetType !== undefined) widgetType = typeof body.widgetType === "string" ? body.widgetType.trim() : "";
          if (body.configuration !== undefined) {
            if (!body.configuration || typeof body.configuration !== "object" || Array.isArray(body.configuration)) {
              sendJson(response, 400, { error: "Widget configuration must be an object." });
              return;
            }
            configuration = body.configuration;
          }
          if (name.length < 2 || name.length > 160 || !WIDGET_TYPES.includes(widgetType)) {
            sendJson(response, 400, { error: "Provide a valid widget name and supported type." });
            return;
          }
          configuration = normalizeWidgetConfiguration(widgetType, { ...configuration, name });
        }
        const status = request.method === "DELETE" ? "archived" : (body.status || "draft");
        const result = await pool.query(
          `UPDATE business_widgets
           SET name = $3, widget_type = $4, configuration = $5::jsonb,
               status = $6, published_at = CASE WHEN $6 = 'published' THEN published_at ELSE NULL END,
               updated_by = $7, updated_at = now()
           WHERE workspace_id = $1 AND id = $2 RETURNING *`,
          [workspaceId, resourceId, name, widgetType, JSON.stringify(configuration), status, session.user.id],
        );
        await writeAudit(pool, {
          workspaceId,
          actorUserId: session.user.id,
          action: request.method === "DELETE" ? "widget.archive" : "widget.update",
          resource: "business_widget",
          resourceId,
          metadata: { status, widgetType },
        });
        sendJson(response, 200, { widget: result.rows[0] });
        return;
      }

      if (resource === "installations" && !resourceId && request.method === "POST") {
        const body = await readJson(request);
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          sendJson(response, 400, { error: "Website installation must be an object." });
          return;
        }
        const domain = normalizeWidgetDomain(body.domain);
        const widgetId = Number(body.widgetId);
        if (!Number.isSafeInteger(widgetId) || widgetId < 1) {
          sendJson(response, 400, { error: "Choose a valid widget." });
          return;
        }
        const widget = await pool.query(
          "SELECT id FROM business_widgets WHERE id = $1 AND workspace_id = $2 AND status = 'published'",
          [widgetId, workspaceId],
        );
        if (!widget.rowCount) {
          sendJson(response, 409, { error: "Publish this workspace widget before registering a website." });
          return;
        }
        const token = createInstallationToken();
        const result = await pool.query(
          `INSERT INTO widget_installations
             (widget_id, workspace_id, domain, status, verification_token_hash, created_by)
           VALUES ($1, $2, $3, 'pending', $4, $5)
           RETURNING id, workspace_id, widget_id, domain, status, created_at`,
          [widgetId, workspaceId, domain, hashInstallationToken(token), session.user.id],
        );
        const signature = getWidgetSignature(process.env.WIDGET_SIGNING_SECRET, workspaceId, widgetId);
        const embedCode = createWidgetEmbedCode(getApplicationBaseUrl(request), widgetId, signature, result.rows[0].id, token);
        await writeAudit(pool, {
          workspaceId,
          actorUserId: session.user.id,
          action: "widget.installation.create",
          resource: "widget_installation",
          resourceId: result.rows[0].id,
          metadata: { widgetId, domain },
        });
        sendJson(response, 201, {
          installation: result.rows[0],
          embedCode,
          instructions: "Add this script to the registered HTTPS website. Installation verification occurs when it first loads.",
        });
        return;
      }

      if (resource === "installations" && resourceId && action === "rotate-token" && request.method === "POST") {
        const token = createInstallationToken();
        const result = await pool.query(
          `UPDATE widget_installations i
           SET verification_token_hash = $3, status = 'pending', verified_at = NULL, updated_at = now()
           FROM business_widgets w
           WHERE i.workspace_id = $1 AND i.id = $2
             AND w.workspace_id = i.workspace_id AND w.id = i.widget_id AND w.status = 'published'
           RETURNING i.id, i.workspace_id, i.widget_id, i.domain, i.status, i.created_at`,
          [workspaceId, resourceId, hashInstallationToken(token)],
        );
        if (!result.rowCount) {
          sendJson(response, 404, { error: "Active widget installation not found." });
          return;
        }
        const signature = getWidgetSignature(process.env.WIDGET_SIGNING_SECRET, workspaceId, result.rows[0].widget_id);
        const embedCode = createWidgetEmbedCode(getApplicationBaseUrl(request), result.rows[0].widget_id, signature, resourceId, token);
        await writeAudit(pool, {
          workspaceId,
          actorUserId: session.user.id,
          action: "widget.installation.rotate_token",
          resource: "widget_installation",
          resourceId,
        });
        sendJson(response, 200, { installation: result.rows[0], embedCode });
        return;
      }

      if (resource === "installations" && resourceId && ["PATCH", "DELETE"].includes(request.method)) {
        const body = request.method === "PATCH" ? await readJson(request) : {};
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          sendJson(response, 400, { error: "Website installation update must be an object." });
          return;
        }
        if (request.method === "PATCH" && body.domain === undefined && body.status !== "disabled") {
          sendJson(response, 400, { error: "Change a website domain or disable the installation." });
          return;
        }
        if (body.status && body.status !== "disabled") {
          sendJson(response, 400, { error: "Only disabling an installation is supported." });
          return;
        }
        const domain = body.domain === undefined ? null : normalizeWidgetDomain(body.domain);
        const result = await pool.query(
          `UPDATE widget_installations
           SET domain = COALESCE($3, domain),
               status = CASE WHEN $4 THEN 'disabled' ELSE 'pending' END,
               verified_at = CASE WHEN $4 THEN verified_at ELSE NULL END,
               updated_at = now()
           WHERE workspace_id = $1 AND id = $2
           RETURNING id, workspace_id, widget_id, domain, status, created_at`,
          [workspaceId, resourceId, domain, request.method === "DELETE" || body.status === "disabled"],
        );
        if (!result.rowCount) {
          sendJson(response, 404, { error: "Widget installation not found." });
          return;
        }
        let embedCode;
        if (domain && result.rows[0].status !== "disabled") {
          const token = createInstallationToken();
          await pool.query(
            `UPDATE widget_installations SET verification_token_hash = $3
             WHERE workspace_id = $1 AND id = $2`,
            [workspaceId, resourceId, hashInstallationToken(token)],
          );
          const signature = getWidgetSignature(process.env.WIDGET_SIGNING_SECRET, workspaceId, result.rows[0].widget_id);
          embedCode = createWidgetEmbedCode(getApplicationBaseUrl(request), result.rows[0].widget_id, signature, resourceId, token);
        }
        await writeAudit(pool, {
          workspaceId,
          actorUserId: session.user.id,
          action: result.rows[0].status === "disabled" ? "widget.installation.disable" : "widget.installation.update",
          resource: "widget_installation",
          resourceId,
          metadata: { domain: result.rows[0].domain, status: result.rows[0].status },
        });
        sendJson(response, 200, { installation: result.rows[0], ...(embedCode ? { embedCode } : {}) });
        return;
      }

      if (request.method !== "POST") {
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      if (error.code === "23505") {
        sendJson(response, 409, { error: "A widget installation for this domain already exists." });
        return;
      }
      if (error.code === "23503" || error.code === "23514") {
        sendJson(response, 400, { error: "Widget data failed validation." });
        return;
      }
      if (["definitions", "preview", "installations"].includes(widgetsMatch[2]) &&
          error.message && /widget|domain|HTTPS|entity|valid|review URL/i.test(error.message)) {
        sendJson(response, 400, { error: error.message });
        return;
      }
      console.error("Widget request failed:", error.code || error.message);
      sendJson(response, 503, { error: "Widget data could not be saved." });
    }
    return;
  }

  const privacyMatch = pathname.match(
    /^\/api\/workspaces\/(\d+)\/privacy\/(requests|export|deletion|retention|close)(?:\/(\d+))?$/,
  );
  if (privacyMatch) {
    if (!pool) {
      sendJson(response, 503, { error: "Privacy and account controls are temporarily unavailable." });
      return;
    }
    if (request.method !== "GET" && !isSameOriginMutation(request)) {
      sendJson(response, 403, { error: "Cross-origin request rejected." });
      return;
    }
    try {
      const session = await getUserSession(request);
      if (!session) {
        sendJson(response, 401, { error: "Sign in to manage privacy requests." });
        return;
      }
      const [, workspaceId, resource, recordId] = privacyMatch;
      const workspace = await requireWorkspaceAccess(pool, session.user.id, workspaceId);
      if (!workspace) {
        sendJson(response, 403, { error: "You do not have access to this workspace." });
        return;
      }
      const readPermission = await requireWorkspacePermission(pool, session.user.id, workspaceId, "records.read");
      if (request.method === "GET" && !readPermission) {
        sendJson(response, 403, { error: "You do not have permission to view privacy requests." });
        return;
      }
      if (request.method !== "GET") {
        const managePermission = await requireWorkspacePermission(pool, session.user.id, workspaceId, "workspace.manage");
        if (!managePermission) {
          sendJson(response, 403, { error: "You do not have permission to manage privacy requests." });
          return;
        }
      }

      if (request.method === "GET" && resource === "requests") {
        const result = await pool.query(
          `SELECT id, request_type, status, details, completed_at, created_at, updated_at
           FROM data_subject_requests
           WHERE workspace_id=$1
           ORDER BY created_at DESC LIMIT 200`,
          [workspaceId],
        );
        sendJson(response, 200, { requests: result.rows });
        return;
      }
      if (request.method === "GET" && resource === "retention") {
        const result = await pool.query(
          "SELECT retention_days, legal_hold, updated_at FROM data_retention_policies WHERE workspace_id=$1",
          [workspaceId],
        );
        sendJson(response, 200, {
          retention: result.rows[0] || {
            retention_days: 2555,
            legal_hold: false,
            updated_at: null,
          },
          policyStatus: "default_not_verified",
        });
        return;
      }
      if (request.method === "POST" && ["export", "deletion", "correction"].includes(resource)) {
        const body = await readJson(request);
        const requestType = resource === "export" ? "export" : resource === "deletion" ? "erasure" : "correction";
        const details = typeof body.details === "string" ? body.details.trim().slice(0, 5000) : "";
        if (requestType === "erasure" && details.length < 10) {
          sendJson(response, 400, { error: "Describe the deletion scope before submitting the request." });
          return;
        }
        const result = await pool.query(
          `INSERT INTO data_subject_requests
             (workspace_id, requester_user_id, request_type, details)
           VALUES ($1,$2,$3,$4)
           RETURNING id, request_type, status, details, created_at, updated_at`,
          [workspaceId, session.user.id, requestType, details],
        );
        await writeAudit(pool, {
          workspaceId,
          actorUserId: session.user.id,
          action: `privacy.${requestType}.request`,
          resource: "data_subject_request",
          resourceId: result.rows[0].id,
        });
        sendJson(response, 202, {
          request: result.rows[0],
          message: "Privacy request submitted for review. VERITY must not treat it as completed until authorized staff process it.",
        });
        return;
      }
      if (request.method === "POST" && resource === "retention") {
        const body = await readJson(request);
        const retentionDays = Number(body.retentionDays);
        if (!Number.isInteger(retentionDays) || retentionDays < 30 || retentionDays > 3650) {
          sendJson(response, 400, { error: "Retention days must be an integer from 30 to 3650." });
          return;
        }
        const result = await pool.query(
          `INSERT INTO data_retention_policies
             (workspace_id, retention_days, legal_hold, updated_by)
           VALUES ($1,$2,$3,$4)
           ON CONFLICT (workspace_id)
           DO UPDATE SET retention_days=EXCLUDED.retention_days,
                         legal_hold=EXCLUDED.legal_hold,
                         updated_by=EXCLUDED.updated_by,
                         updated_at=now()
           RETURNING *`,
          [workspaceId, retentionDays, body.legalHold === true, session.user.id],
        );
        sendJson(response, 200, { retention: result.rows[0] });
        return;
      }
      if (request.method === "POST" && resource === "close") {
        const body = await readJson(request);
        if (workspace.role !== "owner") {
          sendJson(response, 403, { error: "Only the workspace owner can request closure." });
          return;
        }
        const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 5000) : "";
        if (reason.length < 10) {
          sendJson(response, 400, { error: "Provide at least 10 characters describing the closure reason." });
          return;
        }
        const result = await pool.query(
          `INSERT INTO workspace_closure_requests
             (workspace_id, requester_user_id, reason)
           VALUES ($1,$2,$3)
           RETURNING id, status, reason, effective_at, created_at, updated_at`,
          [workspaceId, session.user.id, reason],
        );
        await writeAudit(pool, {
          workspaceId,
          actorUserId: session.user.id,
          action: "workspace.closure.request",
          resource: "workspace_closure_request",
          resourceId: result.rows[0].id,
        });
        sendJson(response, 202, {
          request: result.rows[0],
          message: "Closure request submitted. The workspace remains active until authorized completion.",
        });
        return;
      }
      sendJson(response, 405, { error: "Method not allowed." });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Privacy request failed:", error.code || error.message);
      sendJson(response, 503, { error: "Privacy request could not be processed." });
    }
    return;
  }

  const billingMatch = pathname.match(
    /^\/api\/workspaces\/(\d+)\/billing\/(overview|plans|subscription|usage|invoices|billing-profile|checkout)(?:\/([^/]+))?$/,
  );
  if (billingMatch) {
    if (!pool) {
      sendJson(response, 503, { error: "Billing database is not configured." });
      return;
    }
    if (request.method !== "GET" && !isSameOriginMutation(request)) {
      sendJson(response, 403, { error: "Cross-origin request rejected." });
      return;
    }
    try {
      const session = await getUserSession(request);
      if (!session) {
        sendJson(response, 401, { error: "Sign in to manage billing." });
        return;
      }
      const [, workspaceId, resource, resourceId] = billingMatch;
      const workspace = await requireWorkspaceAccess(pool, session.user.id, workspaceId);
      if (!workspace) {
        sendJson(response, 403, { error: "You do not have access to this workspace." });
        return;
      }
      const readOnly = request.method === "GET";
      const permission = await requireWorkspacePermission(
        pool,
        session.user.id,
        workspaceId,
        readOnly ? "records.read" : "workspace.manage",
      );
      if (!permission) {
        sendJson(response, 403, { error: "You do not have billing permission." });
        return;
      }

      if (request.method === "GET" && resource === "plans") {
        const result = await pool.query(
          `SELECT id, code, name, description, status, version, billing_cycles, currency,
                  monthly_amount_minor, annual_amount_minor, trial_days, entitlements,
                  created_at, updated_at
           FROM subscription_plans
           WHERE status='active' AND publication_status='published'
           ORDER BY monthly_amount_minor, annual_amount_minor, id`,
        );
        sendJson(response, 200, { plans: result.rows });
        return;
      }
      if (request.method === "GET" && resource === "subscription") {
        const subscription = await ensureSubscription(pool, workspaceId);
        const usage = await getUsage(pool, workspaceId, subscription);
        sendJson(response, 200, { subscription, usage });
        return;
      }
      if (request.method === "GET" && resource === "usage") {
        const subscription = await ensureSubscription(pool, workspaceId);
        const usage = await getUsage(pool, workspaceId, subscription);
        const limits = subscription.entitlements || {};
        const configuredUsage = {};
        for (const [featureKey, label] of Object.entries(BILLING_FEATURES)) {
          const limit = Object.prototype.hasOwnProperty.call(limits, featureKey)
            ? limits[featureKey]
            : (featureKey === "advanced_analytics" || featureKey === "integrations" ? false : -1);
          configuredUsage[featureKey] = {
            label,
            used: usage.usage[featureKey] || 0,
            limit,
          };
        }
        sendJson(response, 200, {
          periodStart: usage.periodStart,
          periodEnd: usage.periodEnd,
          usage: configuredUsage,
        });
        return;
      }
      if (request.method === "GET" && resource === "invoices") {
        if (resourceId) {
          const found = await pool.query(
            `SELECT id, kind, invoice_reference, amount_minor, currency, status,
                    subtotal_minor, tax_minor, tax_details, refund_minor,
                    billing_period_start, billing_period_end, provider_reference,
                    created_at
             FROM billing_records_phase8
             WHERE workspace_id=$1 AND id=$2`,
            [workspaceId, resourceId],
          );
          if (!found.rowCount) {
            sendJson(response, 404, { error: "Invoice or transaction not found in this workspace." });
            return;
          }
          const record = found.rows[0];
          const pdf = toPdf({
            name: record.invoice_reference || `VERITY billing record ${record.id}`,
            reportType: "billing",
            generatedAt: record.created_at,
            data: {
              invoiceReference: record.invoice_reference || record.provider_reference || String(record.id),
              kind: record.kind,
              status: record.status,
              currency: record.currency || "INR",
              amountMinor: record.amount_minor || 0,
              subtotalMinor: record.subtotal_minor,
              taxMinor: record.tax_minor,
              taxDetails: record.tax_details,
              refundMinor: record.refund_minor,
              billingPeriodStart: record.billing_period_start,
              billingPeriodEnd: record.billing_period_end,
            },
          });
          const safeName = (record.invoice_reference || `billing-record-${record.id}`)
            .replace(/[^a-z0-9_-]+/gi, "-")
            .replace(/^-|-$/g, "")
            .slice(0, 80);
          response.writeHead(200, {
            "Content-Type": "application/pdf",
            "Content-Disposition": `attachment; filename="${safeName}.pdf"`,
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
          });
          response.end(pdf);
          return;
        }
        const result = await pool.query(
          `SELECT id, kind, invoice_reference, amount_minor, currency, status,
                  subtotal_minor, tax_minor, tax_details, refund_minor,
                  billing_period_start, billing_period_end, provider_reference,
                  created_at, updated_at
           FROM billing_records_phase8
           WHERE workspace_id=$1 AND kind IN ('invoice','payment','refund','credit')
           ORDER BY created_at DESC, id DESC LIMIT 200`,
          [workspaceId],
        );
        sendJson(response, 200, { invoices: result.rows, records: result.rows });
        return;
      }
      if (request.method === "GET" && resource === "billing-profile") {
        const result = await pool.query(
          "SELECT * FROM billing_profiles WHERE workspace_id=$1",
          [workspaceId],
        );
        sendJson(response, 200, { billingProfile: result.rows[0] || null });
        return;
      }
      if (request.method === "GET" && resource === "overview") {
        const [subscriptionRow, usage, profile, invoices, planRows] = await Promise.all([
          ensureSubscription(pool, workspaceId).then((value) => value),
          pool.query(
            "SELECT feature_key, used FROM subscription_usage WHERE workspace_id=$1 ORDER BY period_start DESC, feature_key LIMIT 200",
            [workspaceId],
          ),
          pool.query("SELECT * FROM billing_profiles WHERE workspace_id=$1", [workspaceId]),
          pool.query(
            `SELECT id, kind, invoice_reference, amount_minor, currency, status,
                    subtotal_minor, tax_minor, tax_details, refund_minor,
                    provider_reference, created_at
             FROM billing_records_phase8
             WHERE workspace_id=$1
             ORDER BY created_at DESC, id DESC LIMIT 20`,
            [workspaceId],
          ),
          pool.query(
            `SELECT id, code, name, description, version, billing_cycles, currency,
                    monthly_amount_minor, annual_amount_minor, trial_days, entitlements
            FROM subscription_plans WHERE status='active' AND publication_status='published'
             ORDER BY monthly_amount_minor, annual_amount_minor, id`,
          ),
        ]);
        sendJson(response, 200, {
          subscription: subscriptionRow,
          usage: usage.rows,
          billingProfile: profile.rows[0] || null,
          invoices: invoices.rows,
          plans: planRows.rows,
          provider: {
            name: "razorpay",
            configured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
            testMode: process.env.RAZORPAY_TEST_MODE !== "false",
            recurringPrepared: true,
          },
          deferred: {
            analytics: true,
            ai: true,
            storeIntegrations: true,
          },
        });
        return;
      }

      if (request.method === "POST" && resource === "billing-profile") {
        const body = await readJson(request);
        const billingName = typeof body.billingName === "string" ? body.billingName.trim().slice(0, 160) : "";
        const billingEmail = typeof body.billingEmail === "string" ? body.billingEmail.trim().slice(0, 254) : "";
        const billingPhone = typeof body.billingPhone === "string" ? body.billingPhone.trim().slice(0, 40) : "";
        const gstin = typeof body.gstin === "string" ? body.gstin.trim().toUpperCase().slice(0, 15) : null;
        if (billingEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(billingEmail)) {
          sendJson(response, 400, { error: "Enter a valid billing email." });
          return;
        }
        if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) {
          sendJson(response, 400, { error: "Enter a valid GSTIN or leave it blank." });
          return;
        }
        const address = body.address && typeof body.address === "object" && !Array.isArray(body.address)
          ? body.address
          : {};
        const result = await pool.query(
          `INSERT INTO billing_profiles
             (workspace_id,billing_name,billing_email,billing_phone,address,gstin,tax_exempt,updated_by)
           VALUES ($1,$2,$3,$4,$5::jsonb,NULLIF($6,''),COALESCE($7,false),$8)
           ON CONFLICT (workspace_id)
           DO UPDATE SET billing_name=EXCLUDED.billing_name,
                         billing_email=EXCLUDED.billing_email,
                         billing_phone=EXCLUDED.billing_phone,
                         address=EXCLUDED.address,
                         gstin=EXCLUDED.gstin,
                         tax_exempt=EXCLUDED.tax_exempt,
                         updated_by=EXCLUDED.updated_by,
                         updated_at=now()
           RETURNING *`,
          [
            workspaceId,
            billingName,
            billingEmail,
            billingPhone,
            JSON.stringify(address),
            gstin || "",
            body.taxExempt === true,
            session.user.id,
          ],
        );
        await pool.query(
          `INSERT INTO billing_audit_logs
             (workspace_id,actor_user_id,action,metadata)
           VALUES ($1,$2,'billing_profile.update',$3::jsonb)`,
          [workspaceId, session.user.id, JSON.stringify({ gstinPresent: Boolean(gstin) })],
        );
        sendJson(response, 200, { billingProfile: result.rows[0] });
        return;
      }

      if (request.method === "POST" && resource === "plans" && resourceId) {
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }
      if (request.method === "POST" && resource === "plans") {
        sendJson(response, 403, { error: "Subscription plans are managed by authorized platform finance administrators." });
        return;
      }

      if (request.method === "POST" && resource === "subscription") {
        const body = await readJson(request);
        const planCode = typeof body.planCode === "string" ? body.planCode.trim() : "";
        const cycle = normalizeCycle(body.billingCycle);
        const plan = await pool.query(
          "SELECT * FROM subscription_plans WHERE code=$1 AND status='active' AND publication_status='published'",
          [planCode],
        );
        if (!plan.rowCount) {
          sendJson(response, 404, { error: "Subscription plan not found." });
          return;
        }
        if (!Array.isArray(plan.rows[0].billing_cycles) || !plan.rows[0].billing_cycles.includes(cycle)) {
          sendJson(response, 400, { error: "The selected billing cycle is not available for this plan." });
          return;
        }
        const current = await ensureSubscription(pool, workspaceId);
        if (plan.rows[0].code === "free") {
          await withDatabaseTransaction(pool, async (client) => {
            await client.query(
              `UPDATE workspace_subscriptions
               SET plan_id=$2, plan_code=$3, status='active', billing_cycle=$4,
                   scheduled_plan_id=NULL, scheduled_billing_cycle=NULL,
                   scheduled_effective_at=NULL, cancel_at_period_end=false,
                   cancellation_effective_at=NULL, grace_ends_at=NULL,
                   updated_by=$5, updated_at=now()
               WHERE workspace_id=$1`,
              [workspaceId, plan.rows[0].id, plan.rows[0].code, cycle, session.user.id],
            );
            await client.query(
              `INSERT INTO billing_audit_logs (workspace_id,actor_user_id,action,subscription_id,metadata)
               VALUES ($1,$2,'subscription.change',$3,$4::jsonb)`,
              [
                workspaceId,
                session.user.id,
                current.id,
                JSON.stringify({ fromPlanCode: current.plan_code, toPlanCode: plan.rows[0].code, cycle }),
              ],
            );
          });
          const updated = await ensureSubscription(pool, workspaceId);
          sendJson(response, 200, { subscription: updated, scheduled: false, message: "Subscription changed to the free plan." });
          return;
        }
        if (body.scheduleAtPeriodEnd === true && current.current_period_end) {
          await pool.query(
            `UPDATE workspace_subscriptions
             SET scheduled_plan_id=$2, scheduled_billing_cycle=$3,
                 scheduled_effective_at=$4, updated_by=$5, updated_at=now()
             WHERE workspace_id=$1`,
            [workspaceId, plan.rows[0].id, cycle, current.current_period_end, session.user.id],
          );
          await pool.query(
            `INSERT INTO billing_audit_logs (workspace_id,actor_user_id,action,subscription_id,metadata)
             VALUES ($1,$2,'subscription.schedule_change',$3,$4::jsonb)`,
            [
              workspaceId,
              session.user.id,
              current.id,
              JSON.stringify({ toPlanCode: plan.rows[0].code, cycle, effectiveAt: current.current_period_end }),
            ],
          );
          sendJson(response, 200, {
            scheduled: true,
            effectiveAt: current.current_period_end,
            message: "Plan change is scheduled for the end of the current billing period.",
          });
          return;
        }
        sendJson(response, 409, {
          scheduled: false,
          message: "Paid plan changes require an authorized Razorpay checkout or configured scheduled migration.",
          provider: "razorpay",
          configured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
        });
        return;
      }

      if (request.method === "PATCH" && resource === "subscription") {
        const body = await readJson(request);
        const action = typeof body.action === "string" ? body.action : "";
        const current = await ensureSubscription(pool, workspaceId);
        if (action === "cancel") {
          await pool.query(
            `UPDATE workspace_subscriptions
             SET cancel_at_period_end=true,
                 cancellation_effective_at=COALESCE(current_period_end,now() + interval '1 month'),
                 updated_by=$2, updated_at=now()
             WHERE workspace_id=$1`,
            [workspaceId, session.user.id],
          );
          await pool.query(
            `INSERT INTO billing_audit_logs (workspace_id,actor_user_id,action,subscription_id,metadata)
             VALUES ($1,$2,'subscription.cancel_requested',$3,$4::jsonb)`,
            [workspaceId, session.user.id, current.id, JSON.stringify({ providerCancellation: Boolean(current.provider_subscription_ref) })],
          );
          sendJson(response, 200, { message: "Cancellation is scheduled at the end of the paid period.", scheduled: true });
          return;
        }
        if (action === "reactivate") {
          if (current.plan_code !== "free" && current.provider_subscription_ref) {
            await pool.query(
              `UPDATE workspace_subscriptions
               SET cancel_at_period_end=false,
                   cancellation_effective_at=NULL,
                   updated_by=$2,
                   updated_at=now()
               WHERE workspace_id=$1`,
              [workspaceId, session.user.id],
            );
            await pool.query(
              `INSERT INTO billing_audit_logs (workspace_id,actor_user_id,action,subscription_id,metadata)
               VALUES ($1,$2,'subscription.reactivate_requested',$3,'{"provider_authoritative":true}'::jsonb)`,
              [workspaceId, session.user.id, current.id],
            );
            sendJson(response, 409, {
              error: "Paid subscriptions cannot be locally activated. Reactivation requires a verified Razorpay provider event.",
              providerAuthoritative: true,
            });
            return;
          }
          if (current.status === "cancelled" && current.plan_code !== "free") {
            sendJson(response, 409, {
              error: "Paid subscription reactivation is not available until the provider confirms the subscription.",
            });
            return;
          }
          await pool.query(
            `UPDATE workspace_subscriptions
             SET cancel_at_period_end=false, cancellation_effective_at=NULL,
                 status=CASE WHEN status='cancelled' THEN 'active' ELSE status END,
                 updated_by=$2, updated_at=now()
             WHERE workspace_id=$1`,
            [workspaceId, session.user.id],
          );
          await pool.query(
            `INSERT INTO billing_audit_logs (workspace_id,actor_user_id,action,subscription_id,metadata)
             VALUES ($1,$2,'subscription.reactivate',$3,'{}'::jsonb)`,
            [workspaceId, session.user.id, current.id],
          );
          sendJson(response, 200, { message: "Scheduled cancellation was reversed where possible." });
          return;
        }
        sendJson(response, 400, { error: "Choose cancel or reactivate." });
        return;
      }

      if (request.method === "POST" && resource === "checkout") {
        const body = await readJson(request);
        const planCode = typeof body.planCode === "string" ? body.planCode.trim() : "";
        const cycle = normalizeCycle(body.billingCycle);
        const plan = await pool.query(
          "SELECT * FROM subscription_plans WHERE code=$1 AND status='active' AND publication_status='published'",
          [planCode],
        );
        if (!plan.rowCount) {
          sendJson(response, 404, { error: "Subscription plan not found." });
          return;
        }
        if (plan.rows[0].code === "free") {
          sendJson(response, 400, { error: "Free plans do not require checkout." });
          return;
        }
        const keyId = process.env.RAZORPAY_KEY_ID;
        const keySecret = process.env.RAZORPAY_KEY_SECRET;
        if (!keyId || !keySecret) {
          sendJson(response, 503, {
            error: "Razorpay is not configured.",
            missing: [
              !keyId ? "RAZORPAY_KEY_ID" : null,
              !keySecret ? "RAZORPAY_KEY_SECRET" : null,
              !process.env.RAZORPAY_WEBHOOK_SECRET ? "RAZORPAY_WEBHOOK_SECRET" : null,
            ].filter(Boolean),
            testMode: process.env.RAZORPAY_TEST_MODE !== "false",
          });
          return;
        }
        const providerPlanId =
          plan.rows[0].provider_plan_refs?.[cycle] ||
          plan.rows[0].provider_plan_refs?.[`razorpay_${cycle}`] ||
          plan.rows[0].provider_plan_refs?.razorpay;
        if (typeof providerPlanId !== "string" || !providerPlanId) {
          sendJson(response, 409, { error: "This plan has no configured Razorpay plan ID for the selected cycle." });
          return;
        }
        const subscription = await ensureSubscription(pool, workspaceId);
        const checkoutReference = `VRT_${workspaceId}_${crypto.randomUUID()}`;
        const totalCount = cycle === "annual" ? 10 : 120;
        const razorpayResponse = await fetch("https://api.razorpay.com/v1/subscriptions", {
          method: "POST",
          headers: {
            Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            plan_id: providerPlanId,
            total_count: totalCount,
            customer_notify: 1,
            quantity: 1,
            notes: {
              workspaceId: String(workspaceId),
              planCode: plan.rows[0].code,
              billingCycle: cycle,
              checkoutReference,
            },
          }),
          signal: AbortSignal.timeout(15000),
        });
        const checkoutPayload = await razorpayResponse.json().catch(() => ({}));
        if (!razorpayResponse.ok) {
          console.error("Razorpay subscription creation failed:", checkoutPayload.error?.description || razorpayResponse.status);
          sendJson(response, 502, { error: "Razorpay could not create the checkout subscription." });
          return;
        }
        const providerRef = typeof checkoutPayload.id === "string" ? checkoutPayload.id : "";
        if (!providerRef) {
          sendJson(response, 502, { error: "Razorpay returned no subscription reference." });
          return;
        }
        await withDatabaseTransaction(pool, async (client) => {
          await client.query(
            `UPDATE workspace_subscriptions
             SET status='inactive',
                 scheduled_plan_id=$2,
                 scheduled_billing_cycle=$3,
                 provider_subscription_ref=$4,
                 payment_provider='razorpay',
                 updated_by=$5,
                 updated_at=now()
             WHERE workspace_id=$1`,
            [workspaceId, plan.rows[0].id, cycle, providerRef, session.user.id],
          );
          await client.query(
            `INSERT INTO billing_records_phase8
               (workspace_id,kind,amount_minor,currency,status,provider_reference,idempotency_key,metadata)
             VALUES ($1,'payment',0,$2,'pending',$3,$3,$4::jsonb)
             ON CONFLICT (workspace_id, provider_reference) WHERE provider_reference IS NOT NULL DO NOTHING`,
            [
              workspaceId,
              plan.rows[0].currency,
              providerRef,
              JSON.stringify({
                source: "razorpay_checkout",
                planCode,
                billingCycle: cycle,
                checkoutReference,
                simulated: false,
              }),
            ],
          );
          await client.query(
            `INSERT INTO billing_audit_logs
               (workspace_id,actor_user_id,action,subscription_id,metadata)
             VALUES ($1,$2,'subscription.checkout_created',$3,$4::jsonb)`,
            [
              workspaceId,
              session.user.id,
              subscription.id,
              JSON.stringify({ provider: "razorpay", providerReference: providerRef, planCode, billingCycle: cycle }),
            ],
          );
        });
        sendJson(response, 201, {
          provider: "razorpay",
          testMode: process.env.RAZORPAY_TEST_MODE !== "false",
          subscriptionId: providerRef,
          keyId,
          checkoutReference,
          status: "pending",
          message: "Checkout subscription created. Paid status is activated only by a verified Razorpay webhook.",
        });
        return;
      }
      sendJson(response, 405, { error: "Method not allowed." });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Billing request failed:", error.code || error.message);
      sendJson(response, 503, { error: "Billing data could not be loaded or saved." });
    }
    return;
  }

  const governanceMatch = pathname.match(/^\/api\/workspaces\/(\d+)\/governance\/(subscriptions|notifications|consent|audit)$/);
  if (governanceMatch) {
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
        sendJson(response, 401, { error: "Sign in to access workspace governance." });
        return;
      }
      const [, workspaceId, resource] = governanceMatch;
      const workspace = await requireWorkspaceAccess(pool, session.user.id, workspaceId);
      if (!workspace) {
        sendJson(response, 403, { error: "You do not have access to this workspace." });
        return;
      }
      const governancePermission = request.method === "GET" ? "records.read" : "workspace.manage";
      const permission = await requireWorkspacePermission(pool, session.user.id, workspaceId, governancePermission);
      if (!permission) {
        sendJson(response, 403, { error: "You do not have permission for workspace governance." });
        return;
      }
      if (request.method === "GET") {
        const tables = {
          subscriptions: "workspace_subscriptions",
          notifications: "workspace_notifications",
          consent: "consent_records",
          audit: "audit_logs",
        };
        if (resource === "consent") {
          const [consent, policyAcceptances] = await Promise.all([
            pool.query(
              "SELECT * FROM consent_records WHERE workspace_id = $1 ORDER BY recorded_at DESC LIMIT 200",
              [workspaceId],
            ),
            pool.query(
              `SELECT content_id::text, policy_revision, accepted_at
               FROM public.platform_admin_cms_policy_acceptances
               WHERE workspace_id = $1 AND user_id = $2
               ORDER BY accepted_at DESC LIMIT 100`,
              [workspaceId, session.user.id],
            ),
          ]);
          sendJson(response, 200, { consent: consent.rows, policyAcceptances: policyAcceptances.rows });
          return;
        }
        const order =
          resource === "audit" || resource === "notifications"
            ? "created_at DESC"
            : "updated_at DESC";
        const result = await pool.query(
          `SELECT * FROM ${tables[resource]} WHERE workspace_id = $1 ORDER BY ${order} LIMIT 200`,
          [workspaceId],
        );
        sendJson(response, 200, { [resource]: result.rows });
        return;
      }
      if (request.method !== "POST") {
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }
      const body = await readJson(request);
      let result;
      if (resource === "subscriptions") {
        const planCode = typeof body.planCode === "string" ? body.planCode.trim() : "";
        if (!planCode || planCode.length > 80) {
          sendJson(response, 400, { error: "Provide a valid plan code." });
          return;
        }
        result = await pool.query(
          `INSERT INTO workspace_subscriptions (workspace_id, plan_code, status)
           VALUES ($1, $2, 'inactive')
           RETURNING *`,
          [workspaceId, planCode],
        );
      } else if (resource === "notifications") {
        const category = typeof body.category === "string" ? body.category.trim() : "";
        const title = typeof body.title === "string" ? body.title.trim() : "";
        if (!category || category.length > 80 || title.length < 2 || title.length > 160) {
          sendJson(response, 400, { error: "Provide a valid notification category and title." });
          return;
        }
        result = await pool.query(
          `INSERT INTO workspace_notifications
             (workspace_id, recipient_user_id, category, title, body)
           VALUES ($1, NULLIF($2, ''), $3, $4, NULLIF($5, ''))
           RETURNING *`,
          [
            workspaceId,
            typeof body.recipientUserId === "string" ? body.recipientUserId : "",
            category,
            title,
            typeof body.body === "string" ? body.body : "",
          ],
        );
      } else if (resource === "consent") {
        if (body.policyContentId !== undefined) {
          const policyContentId = typeof body.policyContentId === "string" && /^\d+$/.test(body.policyContentId)
            ? body.policyContentId
            : "";
          if (!policyContentId || body.accepted !== true) {
            sendJson(response, 400, { error: "Select a published business policy and confirm acceptance." });
            return;
          }
          const acceptance = await withDatabaseTransaction(pool, async (client) => {
            const policyResult = await client.query(
              `SELECT published.item AS snapshot
               FROM public.platform_admin_cms_content content
               CROSS JOIN LATERAL (
                 SELECT CASE
                   WHEN content.scheduled_snapshot IS NOT NULL
                     AND content.scheduled_at <= now() THEN content.scheduled_snapshot
                   ELSE content.published_snapshot
                 END AS item
               ) published
               WHERE content.id = $1 AND content.content_kind = 'policy'
                 AND published.item IS NOT NULL
                 AND published.item->>'status' IN ('published', 'scheduled')
                 AND published.item->>'visible' = 'true'
                 AND published.item->>'audience' IN ('business', 'all')
                 AND (published.item->>'approved_revision')::integer =
                     (published.item->>'revision_number')::integer
                 AND (published.item->>'effective_at' IS NULL
                   OR (published.item->>'effective_at')::timestamptz <= now())
                 AND (published.item->>'expires_at' IS NULL
                   OR (published.item->>'expires_at')::timestamptz > now())
                 AND (published.item->>'scheduled_at' IS NULL
                   OR (published.item->>'scheduled_at')::timestamptz <= now())
                 AND (published.item->>'scheduled_at' IS NOT NULL
                   OR content.published_snapshot IS NOT NULL)
               FOR SHARE OF content`,
              [policyContentId],
            );
            if (!policyResult.rowCount) {
              throw Object.assign(new Error("This policy is not currently published for business workspaces."), { status: 404 });
            }
            const policy = policyResult.rows[0].snapshot;
            const revision = Number(policy.revision_number);
            const inserted = await client.query(
              `INSERT INTO public.platform_admin_cms_policy_acceptances
                 (content_id, workspace_id, user_id, policy_revision)
               VALUES ($1, $2, $3, $4)
               ON CONFLICT (content_id, workspace_id, user_id, policy_revision) DO NOTHING
               RETURNING id, accepted_at`,
              [policyContentId, workspaceId, session.user.id, revision],
            );
            if (inserted.rowCount) {
              await client.query(
                `INSERT INTO consent_records
                   (workspace_id, subject_ref, purpose, granted, metadata)
                 VALUES ($1, $2, $3, true, $4::jsonb)`,
                [
                  workspaceId,
                  session.user.id,
                  `platform_policy:${policyContentId}:revision:${revision}`,
                  JSON.stringify({ contentId: policyContentId, revision, title: policy.title }),
                ],
              );
              await writeAudit(client, {
                workspaceId,
                actorUserId: session.user.id,
                action: "business.policy.accept",
                resource: "platform_admin_cms_policy",
                resourceId: policyContentId,
                metadata: { revision, slug: policy.slug },
              });
            }
            return {
              accepted: true,
              alreadyAccepted: !inserted.rowCount,
              policy: { id: policyContentId, slug: policy.slug, title: policy.title, revision },
              acceptedAt: inserted.rows[0]?.accepted_at || null,
            };
          });
          sendJson(response, acceptance.alreadyAccepted ? 200 : 201, { acceptance });
          return;
        }
        const subjectRef = typeof body.subjectRef === "string" ? body.subjectRef.trim() : "";
        const purpose = typeof body.purpose === "string" ? body.purpose.trim() : "";
        if (!subjectRef || purpose.length < 2 || purpose.length > 160 || typeof body.granted !== "boolean") {
          sendJson(response, 400, { error: "Provide subject, purpose and granted status." });
          return;
        }
        result = await pool.query(
          `INSERT INTO consent_records (workspace_id, subject_ref, purpose, granted, expires_at)
           VALUES ($1, $2, $3, $4, NULLIF($5, '')::timestamptz)
           RETURNING *`,
          [workspaceId, subjectRef, purpose, body.granted, typeof body.expiresAt === "string" ? body.expiresAt : ""],
        );
      } else {
        const action = typeof body.action === "string" ? body.action.trim() : "";
        if (action.length < 2 || action.length > 160) {
          sendJson(response, 400, { error: "Provide a valid audit action." });
          return;
        }
        result = await pool.query(
          `INSERT INTO audit_logs
             (workspace_id, actor_user_id, action, resource, resource_id, metadata)
           VALUES ($1, $2, $3, NULLIF($4, ''), NULLIF($5, ''), $6::jsonb)
           RETURNING *`,
          [
            workspaceId,
            session.user.id,
            action,
            typeof body.resource === "string" ? body.resource : "",
            typeof body.resourceId === "string" ? body.resourceId : "",
            JSON.stringify(body.metadata && typeof body.metadata === "object" ? body.metadata : {}),
          ],
        );
      }
      sendJson(response, 201, { [resource]: result.rows[0] });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Governance request failed:", error.code || error.message);
      sendJson(response, 503, { error: "Governance data could not be saved." });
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
      const active = await resolveActiveWorkspace(pool, session.user.id, requestedWorkspaceId(request));
      if (!active) {
        sendJson(response, 403, { error: "Select or join a business workspace." });
        return;
      }
      const permission = await requireWorkspacePermission(pool, session.user.id, active.workspaceId, "records.write");
      if (!permission) {
        sendJson(response, 403, { error: "You do not have permission to create workspace QR codes." });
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

      const targetType = body.targetType || "location";
      if (!["business", "location", "product", "service"].includes(targetType)) {
        sendJson(response, 400, { error: "Choose a business, location, product or service QR target." });
        return;
      }
      const dark = typeof body.dark === "string" ? body.dark : "#19243A";
      const light = typeof body.light === "string" ? body.light : "#FFFFFF";
      if (!/^#[0-9A-Fa-f]{6}$/.test(dark) || !/^#[0-9A-Fa-f]{6}$/.test(light) || dark.toLowerCase() === light.toLowerCase()) {
        sendJson(response, 400, { error: "Choose valid, contrasting QR foreground and background colors." });
        return;
      }
      let locationId = null;
      let productId = null;
      let serviceId = null;
      let label = branchName;
      if (targetType === "location" && branchName !== "Main location") {
        const location = await pool.query(
          `SELECT id FROM business_locations_phase4
           WHERE workspace_id=$1 AND name=$2 AND status='active'
           ORDER BY id LIMIT 1`,
          [active.workspaceId, branchName],
        );
        locationId = location.rows[0]?.id || null;
        if (!locationId) {
          sendJson(response, 400, { error: "Choose an active saved workspace location." });
          return;
        }
      } else if (targetType === "product" || targetType === "service") {
        const targetId = Number(body.targetId);
        if (!Number.isSafeInteger(targetId) || targetId < 1) {
          sendJson(response, 400, { error: "Choose a valid product or service." });
          return;
        }
        const table = targetType === "product" ? "business_products" : "business_services";
        const target = await pool.query(
          `SELECT id,name FROM ${table} WHERE workspace_id=$1 AND id=$2 AND status='active'`,
          [active.workspaceId, targetId],
        );
        if (!target.rowCount) {
          sendJson(response, 404, { error: "The selected product or service is not active in this workspace." });
          return;
        }
        label = target.rows[0].name;
        if (targetType === "product") productId = targetId;
        else serviceId = targetId;
      } else if (targetType === "business") {
        label = "Business profile";
      }
      const formId = body.formId ? Number(body.formId) : null;
      if (formId && (!Number.isSafeInteger(formId) || formId < 1 ||
        !(await pool.query("SELECT 1 FROM review_forms WHERE workspace_id=$1 AND id=$2 AND status='published'", [active.workspaceId, formId])).rowCount)) {
        sendJson(response, 400, { error: "Choose a published review form in this workspace." });
        return;
      }
      const token = crypto.randomBytes(24).toString("base64url");
      const origin = request.headers.origin || `${request.socket.encrypted ? "https" : "http"}://${request.headers.host}`;
      const shareUrl = new URL("/write-a-review", origin);
      shareUrl.searchParams.set("token", token);
      const svg = await QRCode.toString(shareUrl.toString(), {
        type: "svg",
        errorCorrectionLevel: "M",
        margin: 2,
        width: 320,
        color: { dark, light },
      });
      const result = await pool.query(
        `INSERT INTO review_qr_codes
          (workspace_id, location_id, product_id, service_id, form_id, label, headline,
           appearance, token_hash, svg, public_url, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12)
         RETURNING id, created_at`,
        [active.workspaceId, locationId, productId, serviceId, formId, label, headline,
          JSON.stringify({ dark, light }), tokenDigest(token), svg, shareUrl.toString(), session.user.id],
      );
      await writeAudit(pool, {
        workspaceId: active.workspaceId,
        actorUserId: session.user.id,
        action: "qr_code.generate",
        resource: "qr_codes",
        resourceId: result.rows[0].id,
      });
      sendJson(response, 201, {
        id: result.rows[0].id,
        createdAt: result.rows[0].created_at,
        branchName: label,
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

  if (pathname === "/api/public/review-form" && request.method === "GET") {
    try {
      if (!pool) {
        sendJson(response, 503, { error: "Review collection is temporarily unavailable." });
        return;
      }
      const token = new URLSearchParams(search).get("token") || "";
      if (!/^[A-Za-z0-9_-]{32}$/.test(token)) {
        sendJson(response, 400, { error: "This review link is invalid." });
        return;
      }
      const tokenHash = tokenDigest(token);
      const resolved = await withDatabaseTransaction(pool, async (client) => {
        const invitation = await client.query(
          `SELECT workspace_id, campaign_id, product_id, service_id, location_id, id,
                  status, opened_at
           FROM review_invitations
           WHERE token_hash=$1 AND status NOT IN ('cancelled','opted_out','failed','completed')
           FOR UPDATE`,
          [tokenHash],
        );
        if (invitation.rowCount) {
          const item = invitation.rows[0];
          if (!item.opened_at) {
            const opened = await client.query(
              `UPDATE review_invitations
               SET opened_at=now(),
                   status=CASE WHEN status IN ('sent','delivered','opened') THEN 'opened' ELSE status END,
                   updated_at=now()
               WHERE workspace_id=$1 AND id=$2 AND opened_at IS NULL`,
              [item.workspace_id, item.id],
            );
            if (opened.rowCount) {
              await client.query(
                `INSERT INTO review_message_events (workspace_id, invitation_id, event_type)
                 VALUES ($1,$2,'opened')`,
                [item.workspace_id, item.id],
              );
            }
          }
          return { ...item, invitation_id: item.id, qr_code_id: null, form_id: null, label: "" };
        }
        const qr = await client.query(
          `UPDATE review_qr_codes SET scan_count=scan_count+1, updated_at=now()
           WHERE token_hash=$1 AND status='active'
           RETURNING workspace_id, location_id, product_id, service_id, form_id, id`,
          [tokenHash],
        );
        if (qr.rowCount) {
          return { ...qr.rows[0], invitation_id: null, campaign_id: null, qr_code_id: qr.rows[0].id, label: "" };
        }
        const link = await client.query(
          `SELECT workspace_id, location_id, product_id, service_id, form_id, label
           FROM review_collection_links WHERE token_hash=$1 AND status='active'`,
          [tokenHash],
        );
        if (link.rowCount) {
          return { ...link.rows[0], invitation_id: null, campaign_id: null, qr_code_id: null };
        }
        const legacy = await client.query(
          `SELECT workspace_id, data->>'branchName' AS label
           FROM portal_records
           WHERE resource='qr_codes' AND is_demo=false AND data->>'token'=$1
           LIMIT 1`,
          [token],
        );
        if (!legacy.rowCount) return null;
        return {
          workspace_id: legacy.rows[0].workspace_id, label: legacy.rows[0].label || "",
          location_id: null, product_id: null, service_id: null, form_id: null,
          invitation_id: null, campaign_id: null, qr_code_id: null,
        };
      });
      if (!resolved) {
        sendJson(response, 404, { error: "This review link is no longer active." });
        return;
      }
      const [profile, product, service, location, form] = await Promise.all([
        pool.query("SELECT business_name FROM business_profiles WHERE workspace_id=$1", [resolved.workspace_id]),
        resolved.product_id
          ? pool.query("SELECT name FROM business_products WHERE workspace_id=$1 AND id=$2 AND status='active'", [resolved.workspace_id, resolved.product_id])
          : Promise.resolve({ rows: [] }),
        resolved.service_id
          ? pool.query("SELECT name FROM business_services WHERE workspace_id=$1 AND id=$2 AND status='active'", [resolved.workspace_id, resolved.service_id])
          : Promise.resolve({ rows: [] }),
        resolved.location_id
          ? pool.query("SELECT name FROM business_locations_phase4 WHERE workspace_id=$1 AND id=$2 AND status='active'", [resolved.workspace_id, resolved.location_id])
          : Promise.resolve({ rows: [] }),
        resolved.form_id
          ? pool.query("SELECT dimensions, questions FROM review_forms WHERE workspace_id=$1 AND id=$2 AND status='published'", [resolved.workspace_id, resolved.form_id])
          : Promise.resolve({ rows: [] }),
      ]);
      sendJson(response, 200, {
        businessName: profile.rows[0]?.business_name || "",
        targetName: product.rows[0]?.name || service.rows[0]?.name || location.rows[0]?.name || resolved.label || "",
        form: form.rows[0] || { dimensions: [], questions: [] },
      });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Public review form lookup failed:", error.code || error.message);
      sendJson(response, 503, { error: "Review form could not be loaded." });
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
      const email = normalizeEmail(body.email);
      const phone = normalizePhone(body.phone);
      const orderReference = typeof body.orderReference === "string" ? body.orderReference.trim() : "";
      const feedbackAnswers = body.feedbackAnswers && typeof body.feedbackAnswers === "object" &&
        !Array.isArray(body.feedbackAnswers) ? body.feedbackAnswers : {};
      if (JSON.stringify(feedbackAnswers).length > 10000) {
        sendJson(response, 400, { error: "Review form answers are too large." });
        return;
      }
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
      if (orderReference && !email && !phone) {
        sendJson(response, 400, { error: "Enter the email address or phone number used for the order to verify its reference." });
        return;
      }
      if (orderReference.length > 160) {
        sendJson(response, 400, { error: "Order reference is too long." });
        return;
      }
      const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
      const submission = await withDatabaseTransaction(pool, async (client) => {
        const invitationResult = await client.query(
          `SELECT workspace_id, campaign_id, customer_id, order_id, product_id, service_id,
                  location_id, status, id
           FROM review_invitations
           WHERE token_hash=$1
             AND status IN ('draft','scheduled','queued','sending','sent','delivered','opened')
           FOR UPDATE`,
          [tokenHash],
        );
        const invitation = invitationResult.rows[0] || null;
        const qrResult = invitation ? { rows: [] } : await client.query(
          `SELECT workspace_id, location_id, product_id, service_id, form_id, id
           FROM review_qr_codes WHERE token_hash=$1 AND status='active' FOR UPDATE`,
          [tokenHash],
        );
        const normalizedLink = await client.query(
          `SELECT workspace_id, location_id, product_id, service_id, label, form_id
           FROM review_collection_links
           WHERE token_hash = $1 AND status = 'active' FOR SHARE`,
          [tokenHash],
        );
        let link = invitation
          ? {
            ...invitation,
            label: "",
            form_id: null,
            invitation_id: invitation.id,
            qr_code_id: null,
          }
          : qrResult.rows[0]
            ? {
              ...qrResult.rows[0],
              label: "",
              invitation_id: null,
              campaign_id: null,
              order_id: null,
              customer_id: null,
              qr_code_id: qrResult.rows[0].id,
            }
            : normalizedLink.rows[0]
              ? { ...normalizedLink.rows[0], invitation_id: null, campaign_id: null, qr_code_id: null }
              : null;
        if (!link) {
          const legacyLink = await client.query(
            `SELECT workspace_id, data->>'branchName' AS branch_name
             FROM portal_records
             WHERE resource = 'qr_codes' AND is_demo = false AND data->>'token' = $1
             LIMIT 1`,
            [token],
          );
          if (!legacyLink.rowCount) return null;
          link = {
            workspace_id: legacyLink.rows[0].workspace_id,
            location_id: null, product_id: null, service_id: null,
            label: legacyLink.rows[0].branch_name || "", form_id: null,
            invitation_id: null, campaign_id: null, qr_code_id: null,
          };
        }
        const workspaceId = link.workspace_id;
        if (link.location_id) {
          const location = await client.query(
            "SELECT 1 FROM business_locations_phase4 WHERE workspace_id=$1 AND id=$2 AND status='active'",
            [workspaceId, link.location_id],
          );
          if (!location.rowCount) return null;
        }
        let form = null;
        if (link.form_id) {
          const foundForm = await client.query(
            "SELECT id, dimensions, questions FROM review_forms WHERE workspace_id=$1 AND id=$2 AND status='published'",
            [workspaceId, link.form_id],
          );
          if (!foundForm.rowCount) return null;
          form = foundForm.rows[0];
        }
        if (form) {
          const knownQuestionIds = new Set([
            ...(form.questions || []).map((question) => question.id),
            ...(form.dimensions || []).map((dimension) => dimension.id),
          ]);
          if (Object.keys(feedbackAnswers).some((key) => !knownQuestionIds.has(key))) {
            throw Object.assign(new Error("Review form answers are invalid."), { status: 400 });
          }
          const requiredIds = [
            ...(form.questions || []),
            ...(form.dimensions || []),
          ].filter((field) => field.required).map((field) => field.id);
          if (requiredIds.some((key) => !feedbackAnswers[key])) {
            throw Object.assign(new Error("Complete the required custom review fields."), { status: 400 });
          }
        }
        if (link.product_id) {
          const product = await client.query(
            "SELECT 1 FROM business_products WHERE workspace_id=$1 AND id=$2 AND status='active'",
            [workspaceId, link.product_id],
          );
          if (!product.rowCount) return null;
        }
        if (link.service_id) {
          const service = await client.query(
            "SELECT 1 FROM business_services WHERE workspace_id=$1 AND id=$2 AND status='active'",
            [workspaceId, link.service_id],
          );
          if (!service.rowCount) return null;
        }
        let orderMatch = null;
        if (link.order_id) {
          if (email || phone) {
            const contactMatch = email && phone
              ? "lower(customer.email) = lower($3) AND regexp_replace(customer.phone, '\\D', '', 'g') = regexp_replace($4, '\\D', '', 'g')"
              : email ? "lower(customer.email) = lower($3)" : "regexp_replace(customer.phone, '\\D', '', 'g') = regexp_replace($4, '\\D', '', 'g')";
            const foundOrder = await client.query(
              `SELECT order_record.id, order_record.customer_id, order_record.location_id
               FROM business_orders order_record
               JOIN business_customers customer
                 ON customer.workspace_id=order_record.workspace_id AND customer.id=order_record.customer_id
               WHERE order_record.workspace_id=$1 AND order_record.id=$2
                 AND order_record.status IN ('confirmed','fulfilled') AND customer.erased_at IS NULL
                 AND order_record.customer_id=$8 AND ${contactMatch}
                 AND ($5::bigint IS NULL OR order_record.location_id=$5)
                 AND ($6::bigint IS NULL OR EXISTS (
                   SELECT 1 FROM order_items item WHERE item.workspace_id=order_record.workspace_id
                     AND item.order_id=order_record.id AND item.product_id=$6))
                 AND ($7::bigint IS NULL OR EXISTS (
                   SELECT 1 FROM order_items item WHERE item.workspace_id=order_record.workspace_id
                     AND item.order_id=order_record.id AND item.service_id=$7))
               LIMIT 1 FOR SHARE OF order_record`,
              [workspaceId, link.order_id, email, phone, link.location_id, link.product_id,
                link.service_id, link.customer_id],
            );
            orderMatch = foundOrder.rows[0] || null;
          }
        } else if (orderReference) {
          const contactMatch = email && phone
            ? "lower(customer.email) = lower($3) AND regexp_replace(customer.phone, '\\D', '', 'g') = regexp_replace($4, '\\D', '', 'g')"
            : email ? "lower(customer.email) = lower($3)" : "regexp_replace(customer.phone, '\\D', '', 'g') = regexp_replace($4, '\\D', '', 'g')";
          const foundOrder = await client.query(
            `SELECT order_record.id, order_record.customer_id, order_record.location_id
             FROM business_orders order_record
             JOIN business_customers customer
               ON customer.workspace_id = order_record.workspace_id AND customer.id = order_record.customer_id
             WHERE order_record.workspace_id = $1 AND lower(order_record.external_reference) = lower($2)
               AND order_record.status IN ('confirmed', 'fulfilled') AND customer.erased_at IS NULL
               AND ${contactMatch}
               AND ($5::bigint IS NULL OR order_record.location_id = $5)
               AND ($6::bigint IS NULL OR EXISTS (
                 SELECT 1 FROM order_items item WHERE item.workspace_id=order_record.workspace_id
                   AND item.order_id=order_record.id AND item.product_id=$6))
               AND ($7::bigint IS NULL OR EXISTS (
                 SELECT 1 FROM order_items item WHERE item.workspace_id=order_record.workspace_id
                   AND item.order_id=order_record.id AND item.service_id=$7))
             LIMIT 1 FOR SHARE OF order_record`,
            [workspaceId, orderReference, email, phone, link.location_id, link.product_id, link.service_id],
          );
          orderMatch = foundOrder.rows[0] || null;
        }
        const customerId = orderMatch?.customer_id ||
          await upsertCustomerFromSubmission(client, workspaceId, customerName, email, phone);
        const verified = Boolean(orderMatch);
        const review = await client.query(
          `INSERT INTO business_reviews
             (workspace_id, product_id, service_id, customer_id, order_id, location_id,
              customer_name, rating, body, is_verified, status, source, campaign_id,
              invitation_id, form_id, qr_code_id, feedback_answers)
           VALUES ($1,$2,$3,$4,$5,COALESCE($6,$7),$8,$9,$10,$11,'pending','review link',
                   $12,$13,$14,$15,$16::jsonb)
           RETURNING id, created_at`,
          [workspaceId, link.product_id || null, link.service_id || null, customerId, orderMatch?.id || null,
            orderMatch?.location_id || null, link.location_id || null,
            customerName, rating, reviewText, verified, link.campaign_id || null,
            link.invitation_id || null, link.form_id || null, link.qr_code_id || null,
            JSON.stringify(feedbackAnswers)],
        );
        if (link.invitation_id) {
          await client.query(
            `UPDATE review_invitations
             SET status='completed', completed_at=now(), updated_at=now()
             WHERE workspace_id=$1 AND id=$2`,
            [workspaceId, link.invitation_id],
          );
        }
        let verificationStatus = "unverified";
        if (orderReference || link.order_id) {
          const verification = await client.query(
            `INSERT INTO purchase_verifications
               (workspace_id, business_review_id, order_id, status, verification_method)
             VALUES ($1,$2,$3,$4,$5) RETURNING id`,
            [workspaceId, review.rows[0].id, orderMatch?.id || null,
              verified ? "verified" : "submitted", verified ? "merchant_order_match" : "none"],
          );
          await client.query(
            `INSERT INTO purchase_verification_history
              (workspace_id, verification_id, event_type, detail)
             VALUES ($1,$2,$3,$4)`,
            [workspaceId, verification.rows[0].id,
              verified ? "matched_order" : "submitted",
              verified ? "Invitation order and customer contact matched a confirmed workspace order."
                : "Purchase evidence did not match a confirmed workspace order and requires review."],
          );
          verificationStatus = verified ? "merchant_confirmed" : "submitted";
        }
        await writeWorkspaceNotification(client, {
          workspaceId,
          category: "new_review",
          title: "New customer review awaiting moderation",
          body: orderReference && !verified
            ? "A customer submitted a review with an order reference that requires manual verification."
            : "A customer submitted a review through a business review link.",
          href: `/screens/review_detail_response.html?reviewId=${encodeURIComponent(review.rows[0].id)}`,
        });
        await writeAudit(client, {
          workspaceId, actorUserId: null, action: "customer_review.submit",
          resource: "business_review", resourceId: review.rows[0].id,
          metadata: {
            productId: link.product_id, serviceId: link.service_id,
            invitationId: link.invitation_id, campaignId: link.campaign_id,
            qrCodeId: link.qr_code_id, hasOrderReference: Boolean(orderReference),
            merchantConfirmed: verified,
          },
        });
        return { workspaceId, review: review.rows[0], verificationStatus };
      });
      if (!submission) {
        sendJson(response, 404, { error: "This review link is no longer active." });
        return;
      }
      sendJson(response, 201, {
        received: true,
        id: submission.review.id,
        purchaseVerification: submission.verificationStatus,
      });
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

  if (pathname === "/api/public/review-unsubscribe" && ["GET", "POST"].includes(request.method)) {
    if (request.method === "GET") {
      const token = new URLSearchParams(search).get("token") || "";
      if (!/^[A-Za-z0-9_-]{32}$/.test(token)) {
        response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
        response.end("This unsubscribe link is invalid.");
        return;
      }
      response.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      response.end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Unsubscribe</title><body><main><h1>Review invitation preferences</h1><p>Confirm if you no longer want review invitations on this channel.</p><form method="post"><input type="hidden" name="token" value="${token}"><button type="submit">Unsubscribe</button></form></main></body></html>`);
      return;
    }
    if (!isSameOriginMutation(request)) {
      sendJson(response, 403, { error: "Cross-origin unsubscribe request rejected." });
      return;
    }
    try {
      if (!request.headers["content-type"]?.startsWith("application/x-www-form-urlencoded")) {
        sendJson(response, 415, { error: "Expected a form submission." });
        return;
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of request) {
        size += chunk.length;
        if (size > 2048) {
          sendJson(response, 413, { error: "Unsubscribe request is too large." });
          return;
        }
        chunks.push(chunk);
      }
      const form = new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
      const token = form.get("token") || "";
      if (!/^[A-Za-z0-9_-]{32}$/.test(token)) {
        sendJson(response, 400, { error: "This unsubscribe link is invalid." });
        return;
      }
      const tokenHash = tokenDigest(token);
      const unsubscribed = await withDatabaseTransaction(pool, async (client) => {
        const found = await client.query(
          `SELECT workspace_id, id, channel, contact_hash, email, phone
           FROM review_invitations WHERE unsubscribe_token_hash=$1 FOR UPDATE`,
          [tokenHash],
        );
        if (!found.rowCount) return null;
        const invitation = found.rows[0];
        const consentHash = invitation.contact_hash || (invitation.email || invitation.phone
          ? crypto.createHash("sha256")
            .update(`${invitation.channel}:${(invitation.email || invitation.phone).toLowerCase()}`).digest("hex")
          : null);
        await client.query(
          "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
          [`${invitation.workspace_id}:${invitation.channel}:${consentHash || "unknown"}`],
        );
        await client.query(
          `UPDATE review_invitations SET status='opted_out', updated_at=now()
           WHERE workspace_id=$1 AND id=$2`,
          [invitation.workspace_id, invitation.id],
        );
        await client.query(
          `UPDATE review_message_jobs SET status='cancelled', updated_at=now()
           WHERE workspace_id=$1 AND invitation_id=$2 AND status IN ('queued','processing')`,
          [invitation.workspace_id, invitation.id],
        );
        if (consentHash) {
          await client.query(
            `INSERT INTO review_channel_consents
              (workspace_id, channel, contact_hash, consent_status, consent_source)
             VALUES ($1,$2,$3,'opted_out','unsubscribe')
             ON CONFLICT (workspace_id, channel, contact_hash)
             DO UPDATE SET consent_status='opted_out', consent_source='unsubscribe', created_at=now()`,
            [invitation.workspace_id, invitation.channel, consentHash],
          );
        }
        await client.query(
          `INSERT INTO review_message_events (workspace_id, invitation_id, event_type)
           VALUES ($1,$2,'unsubscribed')`,
          [invitation.workspace_id, invitation.id],
        );
        return invitation;
      });
      if (!unsubscribed) {
        sendJson(response, 404, { error: "This unsubscribe link is no longer valid." });
        return;
      }
      await writeAudit(pool, {
        workspaceId: unsubscribed.workspace_id, actorUserId: null,
        action: "review_invitation.unsubscribe", resource: "review_invitation",
        resourceId: unsubscribed.id,
      });
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      response.end("<!doctype html><html lang=\"en\"><meta charset=\"utf-8\"><title>Unsubscribed</title><body><main><h1>You are unsubscribed</h1><p>You will no longer receive review invitations on this channel.</p></main></body></html>");
    } catch (error) {
      console.error("Review invitation unsubscribe failed:", error.code || error.message);
      sendJson(response, 503, { error: "Your unsubscribe preference could not be saved." });
    }
    return;
  }

  if (pathname === "/api/webhooks/review-messages" && request.method === "POST") {
    const secret = process.env.REVIEW_MESSAGE_WEBHOOK_SECRET;
    if (!pool || !secret) {
      sendJson(response, 503, { error: "Review message webhook is not configured." });
      return;
    }
    const signatureHeader = request.headers["x-verity-webhook-signature"] || "";
    const signature = signatureHeader.replace(/^sha256=/, "");
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of request) {
        size += chunk.length;
        if (size > 65536) {
          sendJson(response, 413, { error: "Webhook payload is too large." });
          return;
        }
        chunks.push(chunk);
      }
      const rawBody = Buffer.concat(chunks);
      const expected = crypto.createHmac("sha256", secret).update(rawBody).digest();
      const received = Buffer.from(signature, "hex");
      if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) {
        sendJson(response, 401, { error: "Webhook signature is invalid." });
        return;
      }
      const payload = JSON.parse(rawBody.toString("utf8"));
      const eventType = payload.eventType;
      const providerMessageId = typeof payload.providerMessageId === "string" ? payload.providerMessageId : "";
      const providerEventId = typeof payload.eventId === "string" ? payload.eventId.slice(0, 200) : null;
      if (!providerMessageId || !["delivered", "opened", "failed"].includes(eventType)) {
        sendJson(response, 400, { error: "Webhook event is invalid." });
        return;
      }
      const result = await withDatabaseTransaction(pool, async (client) => {
        const found = await client.query(
          `SELECT workspace_id, id FROM review_invitations
           WHERE provider_message_id=$1 LIMIT 1 FOR UPDATE`,
          [providerMessageId],
        );
        if (!found.rowCount) return false;
        const invitation = found.rows[0];
        await client.query(
          `INSERT INTO review_message_events
            (workspace_id, invitation_id, event_type, provider_event_id, occurred_at)
           VALUES ($1,$2,$3,$4,COALESCE($5::timestamptz,now()))
           ON CONFLICT (workspace_id, provider_event_id) WHERE provider_event_id IS NOT NULL DO NOTHING`,
          [invitation.workspace_id, invitation.id, eventType, providerEventId,
            typeof payload.occurredAt === "string" ? payload.occurredAt : null],
        );
        await client.query(
          `UPDATE review_invitations
           SET status=CASE
                 WHEN $3='opened' AND status NOT IN ('completed','opted_out') THEN 'opened'
                 WHEN $3='delivered' AND status='sent' THEN 'delivered'
                 WHEN $3='failed' AND status IN ('sent','queued','sending') THEN 'failed'
                 ELSE status END,
               opened_at=CASE WHEN $3='opened' THEN COALESCE(opened_at,now()) ELSE opened_at END,
               last_error=CASE WHEN $3='failed' THEN 'Provider reported delivery failure.' ELSE last_error END,
               updated_at=now()
           WHERE workspace_id=$1 AND id=$2`,
          [invitation.workspace_id, invitation.id, eventType],
        );
        return true;
      });
      sendJson(response, 202, { accepted: true, matched: result });
    } catch (error) {
      if (error instanceof SyntaxError) {
        sendJson(response, 400, { error: "Webhook payload must be valid JSON." });
        return;
      }
      console.error("Review message webhook failed:", error.code || error.message);
      sendJson(response, 503, { error: "Webhook event could not be recorded." });
    }
    return;
  }

  if (pathname === "/api/health" && request.method === "GET") {
    if (!pool) {
      sendJson(response, 503, { status: "unavailable", error: "DATABASE_URL is not configured." });
      return;
    }
    try {
      const schema = await pool.query(
        `SELECT to_regclass('public.business_workspaces') IS NOT NULL AS business_workspaces,
                to_regclass('public.workspace_memberships') IS NOT NULL AS workspace_memberships,
                to_regclass('public.account_active_workspaces') IS NOT NULL AS account_active_workspaces,
                to_regclass('public.workspace_onboarding') IS NOT NULL AS workspace_onboarding,
                to_regclass('public.business_profiles') IS NOT NULL AS business_profiles`,
      );
      const missingTables = Object.entries(schema.rows[0])
        .filter(([, exists]) => !exists)
        .map(([table]) => table);
      if (missingTables.length) {
        console.error("Business onboarding schema check failed; missing required tables:", missingTables.join(", "));
        sendJson(response, 503, {
          status: "unavailable",
          service: "postgres",
          error: "Database is connected, but business onboarding migrations are incomplete.",
        });
        return;
      }
      sendJson(response, 200, { status: "ok", service: "postgres", businessOnboardingSchema: "ready" });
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
      const active = await resolveActiveWorkspace(pool, session.user.id, requestedWorkspaceId(request));
      if (!active) {
        sendJson(response, 403, { error: "Select or join a business workspace." });
        return;
      }
      const permission = await requireWorkspacePermission(
        pool,
        session.user.id,
        active.workspaceId,
        request.method === "GET" ? "records.read" : "records.write",
      );
      if (!permission) {
        sendJson(response, 403, { error: "You do not have permission to access workspace records." });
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
           WHERE workspace_id = $1 AND resource = $2 AND is_demo = false
           ORDER BY updated_at DESC
           LIMIT 200`,
          [active.workspaceId, resource],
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
        `INSERT INTO portal_records (owner_user_id, workspace_id, resource, data, is_demo)
         VALUES ($1, $2, $3, $4::jsonb, false)
         RETURNING id, data, created_at, updated_at`,
        [session.user.id, active.workspaceId, resource, JSON.stringify(data)],
      );
      await writeAudit(pool, {
        workspaceId: active.workspaceId,
        actorUserId: session.user.id,
        action: "portal_record.create",
        resource,
        resourceId: result.rows[0].id,
      });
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
      const active = await resolveActiveWorkspace(pool, session.user.id, requestedWorkspaceId(request));
      if (!active) {
        sendJson(response, 403, { error: "Select or join a business workspace." });
        return;
      }
      const permissionName = request.method === "DELETE" ? "records.delete" : "records.write";
      const permission = await requireWorkspacePermission(pool, session.user.id, active.workspaceId, permissionName);
      if (!permission) {
        sendJson(response, 403, { error: "You do not have permission to modify workspace records." });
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
           WHERE id = $1 AND resource = $2 AND workspace_id = $3 AND is_demo = false
           RETURNING id`,
          [id, resource, active.workspaceId],
        );
        if (!result.rowCount) {
          sendJson(response, 404, { error: "Portal record not found." });
          return;
        }
        await writeAudit(pool, {
          workspaceId: active.workspaceId,
          actorUserId: session.user.id,
          action: "portal_record.delete",
          resource,
          resourceId: id,
        });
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
         WHERE id = $2 AND resource = $3 AND workspace_id = $4 AND is_demo = false
         RETURNING id, data, created_at, updated_at`,
        [JSON.stringify(data), id, resource, active.workspaceId],
      );
      if (!result.rowCount) {
        sendJson(response, 404, { error: "Portal record not found." });
        return;
      }
      await writeAudit(pool, {
        workspaceId: active.workspaceId,
        actorUserId: session.user.id,
        action: "portal_record.update",
        resource,
        resourceId: id,
      });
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

  const supportReplyMatch = pathname.match(/^\/api\/support-requests\/(\d+)\/replies$/);
  if (supportReplyMatch && request.method === "POST") {
    if (!pool) {
      sendJson(response, 503, { error: "DATABASE_URL is not configured." });
      return;
    }
    if (!isSameOriginMutation(request)) {
      sendJson(response, 403, { error: "Cross-origin request rejected." });
      return;
    }

    let client;
    try {
      const session = await getUserSession(request);
      if (!session) {
        sendJson(response, 401, { error: "Sign in before replying to a support ticket." });
        return;
      }
      const active = await resolveActiveWorkspace(pool, session.user.id, requestedWorkspaceId(request));
      if (!active) {
        sendJson(response, 403, { error: "Select or join a business workspace." });
        return;
      }
      const permission = await requireWorkspacePermission(pool, session.user.id, active.workspaceId, "records.write");
      if (!permission) {
        sendJson(response, 403, { error: "You do not have permission to reply to support tickets." });
        return;
      }
      const body = await readJson(request);
      const message = typeof body.message === "string" ? body.message.trim() : "";
      if (message.length < 1 || message.length > 5000) {
        sendJson(response, 400, { error: "A support reply must be between 1 and 5,000 characters." });
        return;
      }

      client = await pool.connect();
      await client.query("BEGIN");
      const found = await client.query(
        `SELECT ticket.id, ticket.status, ticket.workspace_id
         FROM public.platform_admin_support_tickets ticket
         JOIN public.business_support_requests request
           ON request.id = ticket.business_support_request_id
         WHERE ticket.id = $1 AND ticket.workspace_id = $2
         FOR UPDATE OF ticket`,
        [supportReplyMatch[1], active.workspaceId],
      );
      if (!found.rowCount) {
        await client.query("ROLLBACK");
        sendJson(response, 404, { error: "Support ticket not found." });
        return;
      }

      const currentStatus = found.rows[0].status;
      const nextStatus = "in_progress";
      await client.query(
        `INSERT INTO public.platform_admin_support_messages
           (ticket_id, sender_type, sender_user_id, sender_name, visibility, body)
         VALUES ($1, 'business', $2, 'Business team', 'public', $3)`,
        [found.rows[0].id, session.user.id, message],
      );
      await client.query(
        `UPDATE public.platform_admin_support_tickets
         SET status = $2,
             resolved_at = NULL,
             closed_at = NULL,
             updated_at = now()
         WHERE id = $1`,
        [found.rows[0].id, nextStatus],
      );
      await client.query(
        `INSERT INTO public.platform_admin_support_events
           (ticket_id, actor_type, actor_user_id, event_type, from_status, to_status, reason)
         VALUES ($1, 'business', $2, $3, $4, $5, 'Business replied through the dashboard.')`,
        [
          found.rows[0].id,
          session.user.id,
          ["resolved", "closed"].includes(currentStatus) ? "reopened" : "business_reply",
          currentStatus,
          nextStatus,
        ],
      );
      await writeAudit(client, {
        workspaceId: active.workspaceId,
        actorUserId: session.user.id,
        action: "support_ticket.reply",
        resource: "support_ticket",
        resourceId: found.rows[0].id,
      });
      await client.query("COMMIT");
      sendJson(response, 201, {
        sent: true,
        status: nextStatus,
        customerNotificationSent: false,
      });
    } catch (error) {
      if (client) {
        try {
          await client.query("ROLLBACK");
        } catch (rollbackError) {
          console.error("Business support reply rollback failed:", rollbackError.code || rollbackError.message);
        }
      }
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Business support reply failed:", error.code || error.message);
      sendJson(response, 503, { error: "The support reply could not be saved." });
    } finally {
      client?.release();
    }
    return;
  }

  if (pathname === "/api/support-requests" && ["GET", "POST"].includes(request.method)) {
    if (!pool) {
      sendJson(response, 503, { error: "DATABASE_URL is not configured." });
      return;
    }
    if (request.method === "POST" && !isSameOriginMutation(request)) {
      sendJson(response, 403, { error: "Cross-origin request rejected." });
      return;
    }

    try {
      const session = await getUserSession(request);
      if (!session) {
        sendJson(response, 401, { error: "Sign in before contacting support." });
        return;
      }
      const active = await resolveActiveWorkspace(pool, session.user.id, requestedWorkspaceId(request));
      if (!active) {
        sendJson(response, 403, { error: "Select or join a business workspace." });
        return;
      }
      const permission = await requireWorkspacePermission(
        pool,
        session.user.id,
        active.workspaceId,
        request.method === "GET" ? "records.read" : "records.write",
      );
      if (!permission) {
        sendJson(response, 403, { error: "You do not have permission to access support tickets." });
        return;
      }

      if (request.method === "GET") {
        const result = await pool.query(
          `SELECT ticket.id::text AS id, request.id::text AS source_request_id,
                  request.topic, request.subject, request.status, request.priority,
                  request.assigned_admin_user_id, request.first_response_due_at,
                  request.resolution_due_at, request.first_response_at, request.resolved_at,
                  request.closed_at, request.created_at, request.updated_at,
                  COALESCE((
                    SELECT json_agg(json_build_object(
                      'senderType', message.sender_type,
                      'senderName', message.sender_name,
                      'body', message.body,
                      'createdAt', message.created_at
                    ) ORDER BY message.created_at, message.id)
                    FROM public.platform_admin_support_messages message
                    WHERE message.ticket_id = ticket.id AND message.visibility = 'public'
                  ), '[]'::json) AS messages
           FROM public.business_support_requests request
           JOIN public.platform_admin_support_tickets ticket
             ON ticket.business_support_request_id = request.id
           WHERE request.workspace_id = $1
           ORDER BY request.created_at DESC, ticket.id DESC
           LIMIT 100`,
          [active.workspaceId],
        );
        sendJson(response, 200, { tickets: result.rows, attachmentsEnabled: false });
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
        `INSERT INTO business_support_requests (owner_user_id, workspace_id, topic, subject, details)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, created_at`,
        [session.user.id, active.workspaceId, topic, subject, details],
      );
      const ticket = await pool.query(
        `SELECT id::text AS id
         FROM public.platform_admin_support_tickets
         WHERE business_support_request_id = $1`,
        [result.rows[0].id],
      );
      if (!ticket.rowCount) {
        throw new Error("The shared support ticket was not created.");
      }
      await writeAudit(pool, {
        workspaceId: active.workspaceId,
        actorUserId: session.user.id,
        action: "support_request.create",
        resource: "support_request",
        resourceId: ticket.rows[0].id,
      });
      sendJson(response, 201, {
        id: ticket.rows[0].id,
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
    if (
      path.extname(filePath) === ".html" &&
      !publicScreenPages.has(path.basename(filePath, ".html"))
    ) {
      try {
        content = Buffer.from(addWorkspaceLoadingGate(content.toString("utf8")));
      } catch (renderError) {
        console.error("Workspace loading screen could not be rendered:", renderError.message);
        response.writeHead(500).end("Unable to render requested screen");
        return;
      }
    }
    response.writeHead(200, {
      "Content-Type": mimeTypes[path.extname(filePath)] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Frame-Options": "DENY",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    });
    response.end(request.method === "HEAD" ? undefined : content);
  });
});

const port = Number(process.env.PORT) || 4174;
const host = process.env.HOST || "127.0.0.1";
server.listen(port, host, () => {
  console.log(`Verity Business Portal running at http://${host}:${port}`);
  console.log(pool ? "Postgres integration enabled." : "Postgres integration disabled (DATABASE_URL missing).");
});

const reviewQueueTimer = setInterval(() => {
  void processReviewMessageJobs(pool).catch((error) => {
    console.error("Review message worker cycle failed:", error.code || error.message);
  });
}, 15000);
reviewQueueTimer.unref();
const reviewAutomationTimer = setInterval(() => {
  void processReviewAutomations(pool).catch((error) => {
    console.error("Review automation cycle failed:", error.code || error.message);
  });
}, 60000);
reviewAutomationTimer.unref();

function shutdown() {
  clearInterval(reviewQueueTimer);
  clearInterval(reviewAutomationTimer);
  server.close(() => {
    if (pool) void pool.end().finally(() => process.exit(0));
    else process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
