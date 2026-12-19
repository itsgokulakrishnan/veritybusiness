const { Pool } = require("pg");
const { databaseUrlFromEnv } = require("../lib/database-url");
const { deletePrivateObject } = require("../lib/r2-storage");

async function main() {
  if (process.env.VERITY_EVIDENCE_STORAGE_READY !== "true") {
    throw new Error("Set VERITY_EVIDENCE_STORAGE_READY=true only after completing the evidence-storage health check.");
  }
  const connectionString = databaseUrlFromEnv("DATABASE_URL_UNPOOLED");
  if (!connectionString) throw new Error("DATABASE_URL_UNPOOLED is required.");
  const pool = new Pool({ connectionString, application_name: "verity-evidence-retention", max: 1 });
  try {
    const candidates = await pool.query(
      `SELECT id, object_key
       FROM public.platform_evidence_objects
       WHERE storage_status = 'available' AND legal_hold = false
         AND retention_expires_at IS NOT NULL AND retention_expires_at <= now()
         AND object_key IS NOT NULL
       ORDER BY retention_expires_at, id
       LIMIT 100`,
    );
    let removed = 0;
    for (const candidate of candidates.rows) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const current = await client.query(
          `SELECT object_key FROM public.platform_evidence_objects
           WHERE id = $1 AND storage_status = 'available' AND legal_hold = false
             AND retention_expires_at IS NOT NULL AND retention_expires_at <= now()
           FOR UPDATE`,
          [candidate.id],
        );
        if (!current.rowCount) {
          await client.query("COMMIT");
          continue;
        }
        await deletePrivateObject(current.rows[0].object_key);
        await client.query(
          `UPDATE public.platform_evidence_objects
           SET storage_status = 'expired', object_key = NULL, updated_at = now()
           WHERE id = $1 AND storage_status = 'available' AND legal_hold = false
             AND retention_expires_at <= now()`,
          [candidate.id],
        );
        await client.query(
          `INSERT INTO public.platform_evidence_access_logs
             (evidence_id, actor_kind, action, outcome, reason)
           VALUES ($1, 'system', 'retention_deleted', 'success', 'Configured retention period elapsed.')`,
          [candidate.id],
        );
        await client.query("COMMIT");
        removed += 1;
      } catch (error) {
        await client.query("ROLLBACK").catch((rollbackError) => {
          console.error("Evidence retention rollback failed:", rollbackError.code || rollbackError.message);
        });
        console.error(`Evidence retention failed for record ${candidate.id}:`, error.code || error.message);
      } finally {
        client.release();
      }
    }
    console.log(`Expired ${removed} evidence object(s); ${candidates.rowCount - removed} item(s) require retry.`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("Evidence retention task failed:", error.code || error.message);
  process.exitCode = 1;
});
