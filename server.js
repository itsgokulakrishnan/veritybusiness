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
  if (!workspace || workspace.membership_status !== "active" || workspace.status === "deleted") return null;
  if (allowedRoles && !allowedRoles.includes(workspace.role)) return null;
  return workspace;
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
           WHERE m.user_id = $1 AND m.status = 'active' AND w.status <> 'deleted'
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
        await client.query("COMMIT");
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

  const reviewResponsesMatch = pathname.match(/^\/api\/workspaces\/(\d+)\/reviews\/(\d+)\/responses$/);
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
      const [, workspaceId, reviewId] = reviewResponsesMatch;
      const workspace = await requireWorkspaceAccess(pool, session.user.id, workspaceId);
      if (!workspace) {
        sendJson(response, 403, { error: "You do not have access to this workspace." });
        return;
      }
      const review = await pool.query(
        `SELECT pr.id
         FROM portal_records pr
         JOIN business_workspaces w ON w.owner_user_id = pr.owner_user_id
         WHERE pr.id = $1 AND pr.resource = 'reviews' AND w.id = $2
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
           WHERE workspace_id = $1 AND review_record_id = $2
           ORDER BY created_at DESC`,
          [workspaceId, reviewId],
        );
        sendJson(response, 200, { responses: result.rows });
        return;
      }
      if (request.method !== "POST") {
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
      const result = await pool.query(
        `INSERT INTO review_responses
           (workspace_id, review_record_id, author_user_id, body, status,
            published_at)
         VALUES ($1, $2, $3, $4, $5, CASE WHEN $5 = 'published' THEN now() ELSE NULL END)
         RETURNING id, body, status, published_at, created_at, updated_at`,
        [workspaceId, reviewId, session.user.id, text, status],
      );
      sendJson(response, 201, { response: result.rows[0] });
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

  const issuesMatch = pathname.match(/^\/api\/workspaces\/(\d+)\/issues(?:\/(\d+)\/(events))?$/);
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
        const result = await pool.query(
          `SELECT id, review_record_id, reporter_name, summary, category, priority, status,
                  assigned_user_id, due_at, customer_confirmed_at, reopened_at, created_at, updated_at
           FROM customer_issues
           WHERE workspace_id = $1
           ORDER BY updated_at DESC
           LIMIT 200`,
          [workspaceId],
        );
        sendJson(response, 200, { issues: result.rows });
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
      const result = await pool.query(
        `INSERT INTO customer_issues
           (workspace_id, review_record_id, reporter_name, summary, category, priority, assigned_user_id, due_at)
         VALUES ($1, NULLIF($2::text, '')::bigint, NULLIF($3, ''), $4, $5, $6, NULLIF($7, ''), NULLIF($8, '')::timestamptz)
         RETURNING id, review_record_id, reporter_name, summary, category, priority, status,
                   assigned_user_id, due_at, created_at, updated_at`,
        [
          workspaceId,
          body.reviewRecordId ?? "",
          typeof body.reporterName === "string" ? body.reporterName.trim() : "",
          summary,
          category,
          priority,
          typeof body.assignedUserId === "string" ? body.assignedUserId.trim() : "",
          typeof body.dueAt === "string" ? body.dueAt.trim() : "",
        ],
      );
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

  const collectionMatch = pathname.match(/^\/api\/workspaces\/(\d+)\/collection\/(campaigns|invitations|templates|automations)$/);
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
      const [, workspaceId, resource] = collectionMatch;
      const workspace = await requireWorkspaceAccess(pool, session.user.id, workspaceId);
      if (!workspace) {
        sendJson(response, 403, { error: "You do not have access to this workspace." });
        return;
      }

      if (request.method === "GET") {
        const queries = {
          campaigns: `SELECT * FROM review_campaigns WHERE workspace_id = $1 ORDER BY updated_at DESC LIMIT 200`,
          invitations: `SELECT * FROM review_invitations WHERE workspace_id = $1 ORDER BY updated_at DESC LIMIT 200`,
          templates: `SELECT * FROM message_templates WHERE workspace_id = $1 ORDER BY updated_at DESC LIMIT 200`,
          automations: `SELECT * FROM review_automations WHERE workspace_id = $1 ORDER BY updated_at DESC LIMIT 200`,
        };
        const result = await pool.query(queries[resource], [workspaceId]);
        sendJson(response, 200, { [resource]: result.rows });
        return;
      }
      if (request.method !== "POST") {
        sendJson(response, 405, { error: "Method not allowed." });
        return;
      }

      const body = await readJson(request);
      let result;
      if (resource === "campaigns") {
        const name = typeof body.name === "string" ? body.name.trim() : "";
        if (name.length < 2 || name.length > 160) {
          sendJson(response, 400, { error: "Campaign name must be between 2 and 160 characters." });
          return;
        }
        result = await pool.query(
          `INSERT INTO review_campaigns (workspace_id, name, status, starts_at, ends_at, settings)
           VALUES ($1, $2, 'draft', NULLIF($3, '')::timestamptz, NULLIF($4, '')::timestamptz, $5::jsonb)
           RETURNING *`,
          [
            workspaceId,
            name,
            typeof body.startsAt === "string" ? body.startsAt : "",
            typeof body.endsAt === "string" ? body.endsAt : "",
            JSON.stringify(body.settings && typeof body.settings === "object" ? body.settings : {}),
          ],
        );
      } else if (resource === "invitations") {
        const email = typeof body.email === "string" ? body.email.trim() : "";
        const phone = typeof body.phone === "string" ? body.phone.trim() : "";
        if (!email && !phone) {
          sendJson(response, 400, { error: "Provide an email address or phone number." });
          return;
        }
        result = await pool.query(
          `INSERT INTO review_invitations
             (workspace_id, campaign_id, customer_name, email, phone, status, scheduled_at)
           VALUES ($1, NULLIF($2::text, '')::bigint, NULLIF($3, ''),
                   NULLIF($4, ''), NULLIF($5, ''), 'draft', NULLIF($6, '')::timestamptz)
           RETURNING *`,
          [
            workspaceId,
            body.campaignId ?? "",
            typeof body.customerName === "string" ? body.customerName.trim() : "",
            email,
            phone,
            typeof body.scheduledAt === "string" ? body.scheduledAt : "",
          ],
        );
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
        if (name.length < 2 || name.length > 160 || !triggerType || triggerType.length > 80 || !actionType || actionType.length > 80) {
          sendJson(response, 400, { error: "Provide a valid automation name, trigger and action." });
          return;
        }
        result = await pool.query(
          `INSERT INTO review_automations (workspace_id, name, trigger_type, action_type, config)
           VALUES ($1, $2, $3, $4, $5::jsonb)
           RETURNING *`,
          [
            workspaceId,
            name,
            triggerType,
            actionType,
            JSON.stringify(body.config && typeof body.config === "object" ? body.config : {}),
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

  const catalogMatch = pathname.match(/^\/api\/workspaces\/(\d+)\/catalog\/(locations|products|services|orders)$/);
  if (catalogMatch) {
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
        sendJson(response, 401, { error: "Sign in to manage catalog data." });
        return;
      }
      const [, workspaceId, resource] = catalogMatch;
      const workspace = await requireWorkspaceAccess(pool, session.user.id, workspaceId);
      if (!workspace) {
        sendJson(response, 403, { error: "You do not have access to this workspace." });
        return;
      }
      const tables = {
        locations: "business_locations_phase4",
        products: "business_products",
        services: "business_services",
        orders: "business_orders",
      };
      if (request.method === "GET") {
        const result = await pool.query(
          `SELECT * FROM ${tables[resource]} WHERE workspace_id = $1 ORDER BY updated_at DESC LIMIT 200`,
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
      const name = typeof body.name === "string" ? body.name.trim() : "";
      let result;
      if (resource === "locations") {
        if (name.length < 2 || name.length > 160) {
          sendJson(response, 400, { error: "Location name must be between 2 and 160 characters." });
          return;
        }
        result = await pool.query(
          `INSERT INTO business_locations_phase4 (workspace_id, name, address)
           VALUES ($1, $2, $3::jsonb) RETURNING *`,
          [workspaceId, name, JSON.stringify(body.address && typeof body.address === "object" ? body.address : {})],
        );
      } else if (resource === "products" || resource === "services") {
        if (name.length < 2 || name.length > 160) {
          sendJson(response, 400, { error: "Catalog item name must be between 2 and 160 characters." });
          return;
        }
        const table = tables[resource];
        if (resource === "services") {
          result = await pool.query(
            `INSERT INTO business_services (workspace_id, name, description, location_id, metadata)
             VALUES ($1, $2, NULLIF($3, ''), NULLIF($4::text, '')::bigint, $5::jsonb) RETURNING *`,
            [
              workspaceId,
              name,
              typeof body.description === "string" ? body.description.trim() : "",
              body.locationId ?? "",
              JSON.stringify(body.metadata && typeof body.metadata === "object" ? body.metadata : {}),
            ],
          );
        } else {
          result = await pool.query(
            `INSERT INTO business_products (workspace_id, name, description, metadata)
             VALUES ($1, $2, NULLIF($3, ''), $4::jsonb) RETURNING *`,
            [
              workspaceId,
              name,
              typeof body.description === "string" ? body.description.trim() : "",
              JSON.stringify(body.metadata && typeof body.metadata === "object" ? body.metadata : {}),
            ],
          );
        }
      } else {
        result = await pool.query(
          `INSERT INTO business_orders
             (workspace_id, customer_id, external_reference, status, metadata)
           VALUES ($1, NULLIF($2::text, '')::bigint, NULLIF($3, ''),
                   COALESCE(NULLIF($4, ''), 'pending'), $5::jsonb)
           RETURNING *`,
          [
            workspaceId,
            body.customerId ?? "",
            typeof body.externalReference === "string" ? body.externalReference.trim() : "",
            typeof body.status === "string" ? body.status : "",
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
      console.error("Catalog request failed:", error.code || error.message);
      sendJson(response, 503, { error: "Catalog data could not be saved." });
    }
    return;
  }

  const intelligenceMatch = pathname.match(/^\/api\/workspaces\/(\d+)\/intelligence\/(snapshots|reports|ai)$/);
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
      const [, workspaceId, resource] = intelligenceMatch;
      const workspace = await requireWorkspaceAccess(pool, session.user.id, workspaceId);
      if (!workspace) {
        sendJson(response, 403, { error: "You do not have access to this workspace." });
        return;
      }
      if (request.method === "GET") {
        if (resource === "ai") {
          sendJson(response, 405, { error: "Method not allowed." });
          return;
        }
        const table = resource === "snapshots" ? "analytics_snapshots" : "business_reports";
        const order = resource === "snapshots" ? "period_start DESC" : "updated_at DESC";
        const result = await pool.query(
          `SELECT * FROM ${table} WHERE workspace_id = $1 ORDER BY ${order} LIMIT 200`,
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
      if (resource === "reports") {
        const name = typeof body.name === "string" ? body.name.trim() : "";
        const reportType = typeof body.reportType === "string" ? body.reportType.trim() : "";
        if (name.length < 2 || name.length > 160 || !reportType || reportType.length > 80) {
          sendJson(response, 400, { error: "Provide a valid report name and type." });
          return;
        }
        const result = await pool.query(
          `INSERT INTO business_reports (workspace_id, name, report_type, parameters)
           VALUES ($1, $2, $3, $4::jsonb)
           RETURNING *`,
          [
            workspaceId,
            name,
            reportType,
            JSON.stringify(body.parameters && typeof body.parameters === "object" ? body.parameters : {}),
          ],
        );
        sendJson(response, 201, { report: result.rows[0] });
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

  const widgetsMatch = pathname.match(/^\/api\/workspaces\/(\d+)\/widgets\/(definitions|installations)$/);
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
      const [, workspaceId, resource] = widgetsMatch;
      const workspace = await requireWorkspaceAccess(pool, session.user.id, workspaceId);
      if (!workspace) {
        sendJson(response, 403, { error: "You do not have access to this workspace." });
        return;
      }
      if (request.method === "GET") {
        const table = resource === "definitions" ? "business_widgets" : "widget_installations";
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
      if (resource === "definitions") {
        const name = typeof body.name === "string" ? body.name.trim() : "";
        const widgetType = typeof body.widgetType === "string" ? body.widgetType.trim() : "";
        if (name.length < 2 || name.length > 160 || !widgetType || widgetType.length > 80) {
          sendJson(response, 400, { error: "Provide a valid widget name and type." });
          return;
        }
        const result = await pool.query(
          `INSERT INTO business_widgets (workspace_id, name, widget_type, configuration)
           VALUES ($1, $2, $3, $4::jsonb)
           RETURNING *`,
          [
            workspaceId,
            name,
            widgetType,
            JSON.stringify(body.configuration && typeof body.configuration === "object" ? body.configuration : {}),
          ],
        );
        sendJson(response, 201, { widget: result.rows[0] });
        return;
      }
      const domain = typeof body.domain === "string" ? body.domain.trim().toLowerCase() : "";
      const widgetId = body.widgetId;
      if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain) || !widgetId) {
        sendJson(response, 400, { error: "Provide a valid widget ID and website domain." });
        return;
      }
      const ownedWidget = await pool.query(
        "SELECT id FROM business_widgets WHERE id = $1 AND workspace_id = $2",
        [widgetId, workspaceId],
      );
      if (!ownedWidget.rowCount) {
        sendJson(response, 404, { error: "Widget not found in this workspace." });
        return;
      }
      const result = await pool.query(
        `INSERT INTO widget_installations
           (widget_id, workspace_id, domain, install_token_ref)
         VALUES ($1, $2, $3, NULLIF($4, ''))
         RETURNING *`,
        [
          widgetId,
          workspaceId,
          domain,
          typeof body.installTokenRef === "string" ? body.installTokenRef.trim() : "",
        ],
      );
      sendJson(response, 201, { installation: result.rows[0] });
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Widget request failed:", error.code || error.message);
      sendJson(response, 503, { error: "Widget data could not be saved." });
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
      if (request.method === "GET") {
        const tables = {
          subscriptions: "workspace_subscriptions",
          notifications: "workspace_notifications",
          consent: "consent_records",
          audit: "audit_logs",
        };
        const order =
          resource === "audit" || resource === "notifications"
            ? "created_at DESC"
            : resource === "consent"
              ? "recorded_at DESC"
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
