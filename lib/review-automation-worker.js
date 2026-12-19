const crypto = require("node:crypto");
const { normalizeEmail, normalizePhone } = require("./catalog-api");
const { providerStatus } = require("./review-messaging");
const { sealToken, tokenDigest } = require("./review-worker");

function configFor(automation) {
  const config = automation.config && typeof automation.config === "object" ? automation.config : {};
  const delayHours = Number(config.delayHours ?? 0);
  const followUpHours = Number(config.followUpHours ?? 0);
  const maxFollowUps = Number(config.maxFollowUps ?? 0);
  const channel = ["email", "sms", "whatsapp"].includes(config.channel) ? config.channel : "email";
  return {
    delayHours: Number.isInteger(delayHours) && delayHours >= 0 && delayHours <= 720 ? delayHours : 0,
    followUpHours: Number.isInteger(followUpHours) && followUpHours >= 0 && followUpHours <= 720 ? followUpHours : 0,
    maxFollowUps: Number.isInteger(maxFollowUps) && maxFollowUps >= 0 && maxFollowUps <= 2 ? maxFollowUps : 0,
    channel,
    templateId: Number.isSafeInteger(Number(config.templateId)) && Number(config.templateId) > 0
      ? Number(config.templateId) : null,
  };
}

async function recordRun(pool, { workspaceId, automationId, orderId, invitationId, status, detail }) {
  await pool.query(
    `INSERT INTO review_automation_runs
      (workspace_id, automation_id, order_id, invitation_id, status, detail)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (workspace_id, automation_id, order_id) DO NOTHING`,
    [workspaceId, automationId, orderId, invitationId, status, detail.slice(0, 500)],
  );
}

async function createInvitation(pool, automation, order) {
  const workspaceId = automation.workspace_id;
  const config = configFor(automation);
  const provider = providerStatus()[config.channel];
  if (!provider.configured) {
    await recordRun(pool, {
      workspaceId, automationId: automation.id, orderId: order.id,
      status: "skipped", detail: `Channel not configured: ${provider.missing.join(", ")}`,
    });
    return;
  }
  const recipient = config.channel === "email"
    ? normalizeEmail(order.email)
    : normalizePhone(order.phone);
  if (!recipient || order.consent_status !== "opted_in") {
    await recordRun(pool, {
      workspaceId, automationId: automation.id, orderId: order.id,
      status: "skipped", detail: "Customer has no usable contact or explicit opt-in consent.",
    });
    return;
  }
  const contactHash = crypto.createHash("sha256")
    .update(`${config.channel}:${recipient.toLowerCase()}`).digest("hex");
  const consent = await pool.query(
    `SELECT consent_status FROM review_channel_consents
     WHERE workspace_id=$1 AND channel=$2 AND contact_hash=$3`,
    [workspaceId, config.channel, contactHash],
  );
  if (consent.rows[0]?.consent_status === "opted_out") {
    await recordRun(pool, {
      workspaceId, automationId: automation.id, orderId: order.id,
      status: "skipped", detail: "Customer opted out of this channel.",
    });
    return;
  }
  const recent = await pool.query(
    `SELECT 1 FROM review_invitations
     WHERE workspace_id=$1 AND contact_hash=$2 AND channel=$3
       AND created_at >= now() - interval '30 days'
       AND status NOT IN ('failed','cancelled','opted_out')
     LIMIT 1`,
    [workspaceId, contactHash, config.channel],
  );
  if (recent.rowCount) {
    await recordRun(pool, {
      workspaceId, automationId: automation.id, orderId: order.id,
      status: "skipped", detail: "Invitation frequency limit prevents a duplicate request.",
    });
    return;
  }
  let template = null;
  if (config.templateId) {
    const result = await pool.query(
      `SELECT subject, body FROM message_templates
       WHERE workspace_id=$1 AND id=$2 AND channel=$3 AND status='active'`,
      [workspaceId, config.templateId, config.channel],
    );
    if (!result.rowCount) {
      await recordRun(pool, {
        workspaceId, automationId: automation.id, orderId: order.id,
        status: "failed", detail: "Selected active message template is unavailable.",
      });
      return;
    }
    template = result.rows[0];
  }
  const customerName = order.customer_name || "";
  const body = (template?.body || "Thank you for choosing our business. Please share your honest experience.")
    .replace(/\{\{\s*customer_name\s*\}\}/g, customerName || "there");
  const token = crypto.randomBytes(24).toString("base64url");
  const unsubscribeToken = crypto.randomBytes(24).toString("base64url");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
      [`${workspaceId}:${config.channel}:${contactHash}`],
    );
    const lockedConsent = await client.query(
      `SELECT consent_status FROM review_channel_consents
       WHERE workspace_id=$1 AND channel=$2 AND contact_hash=$3 FOR UPDATE`,
      [workspaceId, config.channel, contactHash],
    );
    if (lockedConsent.rows[0]?.consent_status === "opted_out") {
      await client.query("ROLLBACK");
      await recordRun(pool, {
        workspaceId, automationId: automation.id, orderId: order.id,
        status: "skipped", detail: "Customer opted out of this channel.",
      });
      return;
    }
    const currentFrequency = await client.query(
      `SELECT 1 FROM review_invitations
       WHERE workspace_id=$1 AND contact_hash=$2 AND channel=$3
         AND created_at >= now() - interval '30 days'
         AND status NOT IN ('failed','cancelled','opted_out')
       LIMIT 1`,
      [workspaceId, contactHash, config.channel],
    );
    if (currentFrequency.rowCount) {
      await client.query("ROLLBACK");
      await recordRun(pool, {
        workspaceId, automationId: automation.id, orderId: order.id,
        status: "skipped", detail: "Invitation frequency limit prevents a duplicate request.",
      });
      return;
    }
    const inserted = await client.query(
      `INSERT INTO review_invitations
        (workspace_id, customer_name, email, phone, status, customer_id, order_id,
         channel, template_id, automation_id, token_hash, token_ciphertext,
         unsubscribe_token_hash, unsubscribe_token_ciphertext, contact_hash, consent_recorded_at)
       VALUES ($1,$2,$3,$4,'queued',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,now())
       ON CONFLICT DO NOTHING
       RETURNING id`,
      [workspaceId, customerName, config.channel === "email" ? recipient : null,
        config.channel === "email" ? null : recipient, order.customer_id, order.id, config.channel,
        config.templateId, automation.id, tokenDigest(token), sealToken(token),
        tokenDigest(unsubscribeToken), sealToken(unsubscribeToken), contactHash],
    );
    if (!inserted.rowCount) {
      await client.query("ROLLBACK");
      await recordRun(pool, {
        workspaceId, automationId: automation.id, orderId: order.id,
        status: "skipped", detail: "Invitation already exists for this order or contact.",
      });
      return;
    }
    const invitationId = inserted.rows[0].id;
    const job = await client.query(
      `INSERT INTO review_message_jobs
        (workspace_id, invitation_id, job_type, status, idempotency_key, payload)
       VALUES ($1,$2,'invitation','queued',$3,$4::jsonb) RETURNING id`,
      [workspaceId, invitationId, `automation:${automation.id}:order:${order.id}`,
        JSON.stringify({ subject: template?.subject || "Share your honest experience", body })],
    );
    await client.query(
      `INSERT INTO review_message_events (workspace_id, invitation_id, job_id, event_type)
       VALUES ($1,$2,$3,'queued')`,
      [workspaceId, invitationId, job.rows[0].id],
    );
    await client.query(
      `INSERT INTO review_automation_runs
        (workspace_id, automation_id, order_id, invitation_id, status, detail)
       VALUES ($1,$2,$3,$4,'created','Consent-eligible invitation queued.')`,
      [workspaceId, automation.id, order.id, invitationId],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function scheduleFollowUps(pool, automation) {
  const config = configFor(automation);
  if (!config.followUpHours || !config.maxFollowUps || !providerStatus()[config.channel].configured) return;
  const due = await pool.query(
    `SELECT invitation.id, invitation.workspace_id, invitation.reminder_count,
            invitation.status, invitation.sent_at, invitation.contact_hash,
            invitation.channel, invitation.email, invitation.phone
     FROM review_invitations invitation
     JOIN review_automation_runs run
       ON run.workspace_id=invitation.workspace_id AND run.invitation_id=invitation.id
     WHERE invitation.workspace_id=$1 AND run.automation_id=$2
       AND invitation.status IN ('sent','delivered','opened')
       AND invitation.channel=$3
       AND invitation.reminder_count < $4
       AND COALESCE((
         SELECT max(job.updated_at) FROM review_message_jobs job
         WHERE job.workspace_id=invitation.workspace_id AND job.invitation_id=invitation.id
           AND job.job_type='reminder' AND job.status='sent'
       ), invitation.sent_at) <= now() - ($5 * interval '1 hour')
       AND NOT EXISTS (
         SELECT 1 FROM review_message_jobs job
         WHERE job.workspace_id=invitation.workspace_id AND job.invitation_id=invitation.id
           AND job.job_type='reminder' AND job.status IN ('queued','processing','sent')
           AND job.idempotency_key = 'reminder:' || invitation.id || ':' || (invitation.reminder_count + 1)
       )
     LIMIT 100`,
    [automation.workspace_id, automation.id, config.channel, config.maxFollowUps, config.followUpHours],
  );
  for (const invitation of due.rows) {
    const consent = await pool.query(
      `SELECT consent_status FROM review_channel_consents
       WHERE workspace_id=$1 AND channel=$2 AND contact_hash=$3`,
      [invitation.workspace_id, invitation.channel, invitation.contact_hash],
    );
    if (consent.rows[0]?.consent_status === "opted_out") continue;
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const current = await client.query(
        `UPDATE review_invitations SET reminder_count=reminder_count+1, updated_at=now()
         WHERE workspace_id=$1 AND id=$2 AND status IN ('sent','delivered','opened')
           AND reminder_count=$3 RETURNING id`,
        [invitation.workspace_id, invitation.id, invitation.reminder_count],
      );
      if (!current.rowCount) {
        await client.query("ROLLBACK");
        continue;
      }
      const job = await client.query(
        `INSERT INTO review_message_jobs
          (workspace_id, invitation_id, job_type, status, idempotency_key, payload)
         VALUES ($1,$2,'reminder','queued',$3,$4::jsonb)
         ON CONFLICT (workspace_id, idempotency_key) DO NOTHING
         RETURNING id`,
        [invitation.workspace_id, invitation.id,
          `reminder:${invitation.id}:${invitation.reminder_count + 1}`,
          JSON.stringify({ subject: "A reminder to share your honest experience",
            body: "If you have not shared feedback yet, you can still leave an honest review." })],
      );
      if (job.rowCount) {
        await client.query(
          `INSERT INTO review_message_events (workspace_id, invitation_id, job_id, event_type)
           VALUES ($1,$2,$3,'queued')`,
          [invitation.workspace_id, invitation.id, job.rows[0].id],
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}

async function processReviewAutomations(pool) {
  if (!pool) return;
  const automations = await pool.query(
    `SELECT id, workspace_id, trigger_type, config, created_at
     FROM review_automations WHERE status='active'
       AND trigger_type IN ('order_fulfilled','product_delivered','service_completed')
     ORDER BY id LIMIT 200`,
  );
  for (const automation of automations.rows) {
    const config = configFor(automation);
    await scheduleFollowUps(pool, automation);
    const dueOrders = await pool.query(
      `SELECT order_record.id, order_record.customer_id, customer.name AS customer_name,
              customer.email, customer.phone, customer.consent_status
       FROM business_orders order_record
       JOIN business_customers customer
         ON customer.workspace_id=order_record.workspace_id AND customer.id=order_record.customer_id
       WHERE order_record.workspace_id=$1 AND order_record.status='fulfilled'
         AND order_record.fulfilled_at >= $2
         AND order_record.fulfilled_at <= now() - ($3 * interval '1 hour')
         AND customer.erased_at IS NULL
         AND ($4 <> 'product_delivered' OR EXISTS (
           SELECT 1 FROM order_items item WHERE item.workspace_id=order_record.workspace_id
             AND item.order_id=order_record.id AND item.product_id IS NOT NULL))
         AND ($4 <> 'service_completed' OR EXISTS (
           SELECT 1 FROM order_items item WHERE item.workspace_id=order_record.workspace_id
             AND item.order_id=order_record.id AND item.service_id IS NOT NULL))
         AND NOT EXISTS (
           SELECT 1 FROM review_automation_runs run
           WHERE run.workspace_id=$1 AND run.automation_id=$5 AND run.order_id=order_record.id
             AND run.status IN ('created','queued','skipped','failed'))
       ORDER BY order_record.fulfilled_at LIMIT 100`,
      [automation.workspace_id, automation.created_at, config.delayHours, automation.trigger_type, automation.id],
    );
    for (const order of dueOrders.rows) {
      try {
        await createInvitation(pool, automation, order);
      } catch (error) {
        console.error("Review automation execution failed:", error.code || error.message);
        await recordRun(pool, {
          workspaceId: automation.workspace_id, automationId: automation.id,
          orderId: order.id, status: "failed", detail: "Automation could not create an invitation.",
        });
      }
    }
  }
}

module.exports = { processReviewAutomations };
