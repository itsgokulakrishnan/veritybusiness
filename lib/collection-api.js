const { providerStatus } = require("./review-messaging");

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

function validFormDefinition(name, dimensions, questions) {
  const validItems = (items) => {
    const ids = new Set();
    return items.every((item) => {
      if (!isObject(item) || typeof item.id !== "string" ||
          !/^[a-zA-Z0-9_-]{1,40}$/.test(item.id) || ids.has(item.id) ||
          typeof item.label !== "string" || item.label.trim().length < 2 ||
          item.label.length > 250 || (item.required !== undefined && typeof item.required !== "boolean")) return false;
      ids.add(item.id);
      return true;
    });
  };
  return name.length >= 2 && name.length <= 160 &&
    dimensions.length <= 12 && questions.length <= 12 &&
    validItems(dimensions) && validItems(questions) &&
    questions.every((question) => question.type === "text" ||
      (question.type === "choice" && Array.isArray(question.options) &&
        question.options.length >= 2 && question.options.length <= 8 &&
        question.options.every((choice) => typeof choice === "string" && choice.trim().length > 0 && choice.length <= 100)));
}

async function handleCollectionApi(request, response, pathname, search, dependencies) {
  const match = pathname.match(
    /^\/api\/workspaces\/(\d+)\/collection\/(stats|provider-status|forms|qr-codes|automation-runs|events)(?:\/(\d+))?$/,
  );
  if (!match) return false;
  const { pool, getUserSession, requireWorkspaceAccess, requireWorkspacePermission,
    isSameOriginMutation, readJson, sendJson, writeAudit } = dependencies;
  if (!pool) {
    sendJson(response, 503, { error: "DATABASE_URL is not configured." });
    return true;
  }
  if (request.method !== "GET" && !isSameOriginMutation(request)) {
    sendJson(response, 403, { error: "Cross-origin request rejected." });
    return true;
  }
  try {
    const session = await getUserSession(request);
    if (!session) {
      sendJson(response, 401, { error: "Sign in to manage review collection." });
      return true;
    }
    const [, workspaceId, resource, recordId] = match;
    if (!await requireWorkspaceAccess(pool, session.user.id, workspaceId)) {
      sendJson(response, 403, { error: "You do not have access to this workspace." });
      return true;
    }
    const permission = request.method === "GET" ? "records.read" : "records.write";
    if (!await requireWorkspacePermission(pool, session.user.id, workspaceId, permission)) {
      sendJson(response, 403, { error: "You do not have permission for review collection." });
      return true;
    }

    if (resource === "stats" && request.method === "GET" && !recordId) {
      const params = new URLSearchParams(search);
      const from = params.get("from");
      const to = params.get("to");
      if ((from && !validDate(from)) || (to && !validDate(to))) {
        sendJson(response, 400, { error: "Use valid YYYY-MM-DD date range values." });
        return true;
      }
      if (from && to && from > to) {
        sendJson(response, 400, { error: "The start date must be on or before the end date." });
        return true;
      }
      if (from && to && Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`) > 366 * 86400000) {
        sendJson(response, 400, { error: "Date ranges are limited to 367 days." });
        return true;
      }
      const result = await pool.query(
        `WITH invite_stats AS (
           SELECT count(*) FILTER (WHERE sent_at IS NOT NULL) AS sent,
                  count(*) FILTER (WHERE sent_at IS NOT NULL AND status IN ('delivered', 'opened', 'completed')) AS delivered,
                  count(*) FILTER (WHERE opened_at IS NOT NULL OR status IN ('opened', 'completed')) AS opened,
                  count(*) FILTER (WHERE sent_at IS NOT NULL AND status = 'completed') AS completed,
                  count(*) FILTER (WHERE status = 'failed') AS failed
           FROM review_invitations
           WHERE workspace_id = $1
             AND created_at >= COALESCE($2::date, '-infinity'::date)
             AND created_at < COALESCE($3::date + interval '1 day', 'infinity'::date)
         ),
         channels AS (
           SELECT channel,
                  count(*) FILTER (WHERE sent_at IS NOT NULL) AS sent,
                  count(*) FILTER (WHERE sent_at IS NOT NULL AND status IN ('delivered', 'opened', 'completed')) AS delivered,
                  count(*) FILTER (WHERE sent_at IS NOT NULL AND status = 'completed') AS completed
           FROM review_invitations
           WHERE workspace_id = $1
             AND created_at >= COALESCE($2::date, '-infinity'::date)
             AND created_at < COALESCE($3::date + interval '1 day', 'infinity'::date)
           GROUP BY channel
         ),
         qr_stats AS (
           SELECT COALESCE(sum(scan_count), 0) AS scans
           FROM review_qr_codes
           WHERE workspace_id = $1 AND status = 'active'
         )
         SELECT invite_stats.*,
                qr_stats.scans,
                COALESCE((SELECT jsonb_agg(to_jsonb(channels) ORDER BY channels.channel) FROM channels), '[]'::jsonb) AS channels
         FROM invite_stats CROSS JOIN qr_stats`,
        [workspaceId, from, to],
      );
      const row = result.rows[0];
      const trend = await pool.query(
        `SELECT to_char(created_at::date, 'YYYY-MM-DD') AS day,
                count(*) FILTER (WHERE sent_at IS NOT NULL) AS sent,
                count(*) FILTER (WHERE sent_at IS NOT NULL AND status='completed') AS completed
         FROM review_invitations
         WHERE workspace_id=$1
           AND created_at >= COALESCE($2::date, current_date - interval '29 days')
           AND created_at < COALESCE($3::date + interval '1 day', current_date + interval '1 day')
         GROUP BY created_at::date ORDER BY created_at::date`,
        [workspaceId, from, to],
      );
      sendJson(response, 200, {
        stats: {
          ...row,
          conversionRate: Number(row.sent) ? Number(((Number(row.completed) / Number(row.sent)) * 100).toFixed(1)) : 0,
          dateRange: { from: from || null, to: to || null },
          trend: trend.rows,
        },
      });
      return true;
    }

    if (resource === "provider-status" && request.method === "GET" && !recordId) {
      sendJson(response, 200, { providers: providerStatus() });
      return true;
    }

    if (resource === "forms") {
      if (request.method === "GET" && !recordId) {
        const forms = await pool.query(
          "SELECT id, name, status, dimensions, questions, created_at, updated_at FROM review_forms WHERE workspace_id=$1 ORDER BY updated_at DESC",
          [workspaceId],
        );
        sendJson(response, 200, { forms: forms.rows });
        return true;
      }
      if (request.method === "POST" && !recordId) {
        const body = await readJson(request);
        const name = typeof body.name === "string" ? body.name.trim() : "";
        const dimensions = Array.isArray(body.dimensions) ? body.dimensions : [];
        const questions = Array.isArray(body.questions) ? body.questions : [];
        if (!validFormDefinition(name, dimensions, questions)) {
          sendJson(response, 400, { error: "Provide a valid form name, up to 12 rating dimensions and up to 12 supported questions." });
          return true;
        }
        const status = body.status === "published" ? "published" : "draft";
        const created = await pool.query(
          `INSERT INTO review_forms (workspace_id, name, status, dimensions, questions, created_by)
           VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,$6)
           RETURNING id, name, status, dimensions, questions, created_at, updated_at`,
          [workspaceId, name, status, JSON.stringify(dimensions), JSON.stringify(questions), session.user.id],
        );
        await writeAudit(pool, {
          workspaceId, actorUserId: session.user.id, action: "review_form.create",
          resource: "review_form", resourceId: created.rows[0].id,
        });
        sendJson(response, 201, { form: created.rows[0] });
        return true;
      }
      if (request.method === "PATCH" && recordId) {
        const body = await readJson(request);
        const values = {
          draft: "draft",
          published: "published",
          archived: "archived",
        };
        const newName = typeof body.name === "string" ? body.name.trim() : null;
        const newDimensions = Array.isArray(body.dimensions) ? body.dimensions : null;
        const newQuestions = Array.isArray(body.questions) ? body.questions : null;
        const current = await pool.query(
          "SELECT name, dimensions, questions FROM review_forms WHERE workspace_id=$1 AND id=$2",
          [workspaceId, recordId],
        );
        if (!current.rowCount) {
          sendJson(response, 404, { error: "Review form not found." });
          return true;
        }
        if (!validFormDefinition(
          newName || current.rows[0].name,
          newDimensions || current.rows[0].dimensions,
          newQuestions || current.rows[0].questions,
        )) {
          sendJson(response, 400, { error: "Review form fields are invalid." });
          return true;
        }
        if (body.status !== undefined && !values[body.status]) {
          sendJson(response, 400, { error: "Form status is invalid." });
          return true;
        }
        const updated = await pool.query(
          `UPDATE review_forms SET
             name = COALESCE($3, name),
             status = COALESCE($4, status),
             dimensions = COALESCE($5::jsonb, dimensions),
             questions = COALESCE($6::jsonb, questions),
             updated_at = now()
           WHERE workspace_id=$1 AND id=$2
           RETURNING id, name, status, dimensions, questions, created_at, updated_at`,
          [
            workspaceId, recordId,
            newName,
            body.status || null,
            newDimensions ? JSON.stringify(newDimensions) : null,
            newQuestions ? JSON.stringify(newQuestions) : null,
          ],
        );
        if (!updated.rowCount) {
          sendJson(response, 404, { error: "Review form not found." });
          return true;
        }
        await writeAudit(pool, {
          workspaceId, actorUserId: session.user.id, action: "review_form.update",
          resource: "review_form", resourceId: recordId,
        });
        sendJson(response, 200, { form: updated.rows[0] });
        return true;
      }
      sendJson(response, 405, { error: "Method not allowed." });
      return true;
    }

    if (resource === "qr-codes") {
      if (request.method === "GET" && !recordId) {
        const result = await pool.query(
          `SELECT id, location_id, product_id, service_id, label, headline, status, public_url,
                  scan_count, created_at, updated_at, svg
           FROM review_qr_codes WHERE workspace_id=$1 ORDER BY updated_at DESC LIMIT 200`,
          [workspaceId],
        );
        sendJson(response, 200, { qrCodes: result.rows });
        return true;
      }
      if (request.method === "PATCH" && recordId) {
        const body = await readJson(request);
        if (!["active", "archived"].includes(body.status)) {
          sendJson(response, 400, { error: "QR code status must be active or archived." });
          return true;
        }
        const updated = await pool.query(
          `UPDATE review_qr_codes SET status=$3, updated_at=now()
           WHERE workspace_id=$1 AND id=$2 RETURNING id, status`,
          [workspaceId, recordId, body.status],
        );
        if (!updated.rowCount) {
          sendJson(response, 404, { error: "QR code not found." });
          return true;
        }
        await writeAudit(pool, {
          workspaceId, actorUserId: session.user.id, action: `review_qr_code.${body.status}`,
          resource: "review_qr_code", resourceId: recordId,
        });
        sendJson(response, 200, { qrCode: updated.rows[0] });
        return true;
      }
      sendJson(response, 405, { error: "Method not allowed." });
      return true;
    }

    if (resource === "automation-runs" && request.method === "GET" && !recordId) {
      const runs = await pool.query(
        `SELECT id, automation_id, order_id, invitation_id, status, detail, created_at
         FROM review_automation_runs WHERE workspace_id=$1
         ORDER BY created_at DESC LIMIT 100`,
        [workspaceId],
      );
      sendJson(response, 200, { runs: runs.rows });
      return true;
    }

    if (resource === "events" && request.method === "GET" && !recordId) {
      const events = await pool.query(
        `SELECT event.id, event.invitation_id, event.event_type, event.occurred_at,
                invitation.channel, invitation.customer_name, invitation.status
         FROM review_message_events event
         JOIN review_invitations invitation
           ON invitation.workspace_id=event.workspace_id AND invitation.id=event.invitation_id
         WHERE event.workspace_id=$1
         ORDER BY event.occurred_at DESC LIMIT 100`,
        [workspaceId],
      );
      sendJson(response, 200, { events: events.rows });
      return true;
    }
  } catch (error) {
    if (error.status) {
      sendJson(response, error.status, { error: error.message });
      return true;
    }
    if (error.code === "23505") {
      sendJson(response, 409, { error: "A published review form already exists for this workspace." });
      return true;
    }
    console.error("Review collection API failed:", error.code || error.message);
    sendJson(response, 503, { error: "Review collection data could not be loaded or saved." });
    return true;
  }
  sendJson(response, 405, { error: "Method not allowed." });
  return true;
}

module.exports = { handleCollectionApi };
