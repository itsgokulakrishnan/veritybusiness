const crypto = require("node:crypto");
const { providerStatus, sendReviewMessage } = require("./review-messaging");

function tokenDigest(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function encryptionKey() {
  const configured = process.env.INVITATION_TOKEN_ENCRYPTION_KEY;
  if (!configured) {
    const error = new Error("INVITATION_TOKEN_ENCRYPTION_KEY is not configured.");
    error.code = "PROVIDER_NOT_CONFIGURED";
    throw error;
  }
  return crypto.createHash("sha256").update(configured).digest();
}

function sealToken(token) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url")).join(".");
}

function openToken(value) {
  if (!value) throw new Error("Invitation link token is unavailable.");
  const [iv, tag, encrypted] = value.split(".").map((part) => Buffer.from(part, "base64url"));
  if (!iv || !tag || !encrypted || iv.length !== 12 || tag.length !== 16) {
    throw new Error("Invitation link token could not be decrypted.");
  }
  const decipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}

async function claimJobs(pool) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const jobs = await client.query(
      `SELECT job.id AS job_id, job.workspace_id, job.invitation_id, job.attempts,
              job.max_attempts, job.payload, invitation.channel, invitation.email,
              invitation.phone, invitation.customer_id, invitation.customer_name, invitation.token_ciphertext,
              invitation.unsubscribe_token_ciphertext
       FROM review_message_jobs job
       JOIN review_invitations invitation
         ON invitation.workspace_id = job.workspace_id AND invitation.id = job.invitation_id
       WHERE job.status = 'queued' AND job.due_at <= now()
       ORDER BY job.due_at, job.id
       FOR UPDATE OF job SKIP LOCKED
       LIMIT 10`,
    );
    const claimed = [];
    for (const job of jobs.rows) {
      const leaseId = crypto.randomUUID();
      await client.query(
        `UPDATE review_message_jobs
         SET status = 'processing', lease_id = $3, attempts = attempts + 1, updated_at = now()
         WHERE workspace_id = $1 AND id = $2`,
        [job.workspace_id, job.job_id, leaseId],
      );
      await client.query(
        `UPDATE review_invitations SET status = 'sending', last_error = NULL, updated_at = now()
         WHERE workspace_id = $1 AND id = $2 AND status IN ('queued', 'scheduled', 'draft', 'failed')`,
        [job.workspace_id, job.invitation_id],
      );
      claimed.push({ ...job, lease_id: leaseId, attempts: job.attempts + 1 });
    }
    await client.query("COMMIT");
    return claimed;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function recordJobResult(pool, job, outcome) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (outcome.error.code === "INVITATION_CANCELLED") {
      await client.query(
        `UPDATE review_message_jobs SET status='cancelled', last_error=$3,
           lease_id=NULL, updated_at=now()
         WHERE workspace_id=$1 AND id=$2 AND lease_id=$4`,
        [job.workspace_id, job.job_id, outcome.error.message.slice(0, 500), job.lease_id],
      );
      await client.query("COMMIT");
      return;
    }
    if (outcome.messageId) {
      await client.query(
        `UPDATE review_message_jobs
         SET status = 'sent', provider_message_id = $3, last_error = NULL,
             lease_id = NULL, updated_at = now()
         WHERE workspace_id = $1 AND id = $2 AND lease_id = $4`,
        [job.workspace_id, job.job_id, outcome.messageId, job.lease_id],
      );
      await client.query(
        `UPDATE review_invitations
         SET status = CASE WHEN status IN ('completed','opened','opted_out','cancelled') THEN status ELSE 'sent' END,
             sent_at = COALESCE(sent_at,now()), provider_message_id = $3,
             last_error = NULL, updated_at = now()
         WHERE workspace_id = $1 AND id = $2`,
        [job.workspace_id, job.invitation_id, outcome.messageId],
      );
      await client.query(
        `INSERT INTO review_message_events (workspace_id, invitation_id, job_id, event_type)
         VALUES ($1, $2, $3, 'sent')`,
        [job.workspace_id, job.invitation_id, job.job_id],
      );
    } else {
      const blocked = outcome.error.code === "PROVIDER_NOT_CONFIGURED";
      const retry = !blocked && job.attempts < job.max_attempts;
      const nextStatus = blocked ? "blocked" : retry ? "queued" : "failed";
      const delaySeconds = Math.min(3600, 30 * (2 ** Math.max(0, job.attempts - 1)));
      const errorText = outcome.error.message.slice(0, 500);
      await client.query(
        `UPDATE review_message_jobs
         SET status = $3, due_at = CASE WHEN $3 = 'queued' THEN now() + ($4 * interval '1 second') ELSE due_at END,
             last_error = $5, lease_id = NULL, updated_at = now()
         WHERE workspace_id = $1 AND id = $2 AND lease_id = $6`,
        [job.workspace_id, job.job_id, nextStatus, delaySeconds, errorText, job.lease_id],
      );
      await client.query(
        `UPDATE review_invitations
         SET status = CASE WHEN $3 = 'blocked' THEN 'draft' WHEN $3 = 'failed' THEN 'failed' ELSE 'queued' END,
             last_error = $4, updated_at = now()
         WHERE workspace_id = $1 AND id = $2`,
        [job.workspace_id, job.invitation_id, nextStatus, errorText],
      );
      if (!retry) {
        await client.query(
          `INSERT INTO review_message_events (workspace_id, invitation_id, job_id, event_type)
           VALUES ($1, $2, $3, 'failed')`,
          [job.workspace_id, job.invitation_id, job.job_id],
        );
      }
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function processReviewMessageJobs(pool) {
  if (!pool) return;
  const jobs = await claimJobs(pool);
  for (const job of jobs) {
    try {
      const eligibility = await pool.query(
        `SELECT invitation.status, customer.consent_status, consent.consent_status AS channel_consent
         FROM review_invitations invitation
         LEFT JOIN business_customers customer
           ON customer.workspace_id=invitation.workspace_id AND customer.id=invitation.customer_id
         LEFT JOIN review_channel_consents consent
           ON consent.workspace_id=invitation.workspace_id
          AND consent.channel=invitation.channel AND consent.contact_hash=invitation.contact_hash
         WHERE invitation.workspace_id=$1 AND invitation.id=$2`,
        [job.workspace_id, job.invitation_id],
      );
      if (!eligibility.rowCount || ["opted_out", "cancelled", "completed"].includes(eligibility.rows[0].status) ||
          eligibility.rows[0].consent_status === "opted_out" ||
          eligibility.rows[0].channel_consent === "opted_out") {
        const error = new Error("Invitation was cancelled or the recipient opted out.");
        error.code = "INVITATION_CANCELLED";
        throw error;
      }
      const configured = providerStatus()[job.channel]?.configured;
      if (!configured) {
        const missing = providerStatus()[job.channel]?.missing.join(", ") || "provider configuration";
        const error = new Error(`The ${job.channel} provider is not configured: ${missing}.`);
        error.code = "PROVIDER_NOT_CONFIGURED";
        throw error;
      }
      const token = openToken(job.token_ciphertext);
      const unsubscribeToken = openToken(job.unsubscribe_token_ciphertext);
      const base = process.env.PUBLIC_APP_URL.replace(/\/+$/, "");
      const reviewUrl = new URL("/write-a-review", base);
      reviewUrl.searchParams.set("token", token);
      const unsubscribeUrl = new URL("/api/public/review-unsubscribe", base);
      unsubscribeUrl.searchParams.set("token", unsubscribeToken);
      const recipient = job.channel === "email" ? job.email : job.phone;
      const messageId = await sendReviewMessage({
        channel: job.channel,
        recipient,
        customerName: job.customer_name || "",
        subject: job.payload.subject,
        body: job.payload.body,
        reviewUrl: reviewUrl.toString(),
        unsubscribeUrl: unsubscribeUrl.toString(),
      });
      await recordJobResult(pool, job, { messageId });
    } catch (error) {
      await recordJobResult(pool, job, { error });
      if (error.code !== "PROVIDER_NOT_CONFIGURED") {
        console.error("Review message delivery attempt failed:", error.message);
      }
    }
  }
}

module.exports = {
  processReviewMessageJobs,
  openToken,
  sealToken,
  tokenDigest,
};
