const fs = require("node:fs/promises");
const path = require("node:path");
const { Pool } = require("pg");
const { databaseUrlFromEnv } = require("../lib/database-url");

const connectionString = databaseUrlFromEnv("DATABASE_URL_UNPOOLED");
if (!connectionString) {
  throw new Error("DATABASE_URL_UNPOOLED is required to run database migrations.");
}

const migrationsDirectory = path.resolve(__dirname, "../migrations");
const pool = new Pool({
  connectionString,
  application_name: "verity-business-portal-migrations",
  connectionTimeoutMillis: 10000,
  max: 1,
});

async function runMigrations() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(84620167)");
    await client.query(`
      CREATE TABLE IF NOT EXISTS portal_schema_migrations (
        version text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const files = (await fs.readdir(migrationsDirectory))
      .filter((file) => file.endsWith(".sql"))
      .sort();
    for (const file of files) {
      const alreadyApplied = await client.query(
        "SELECT 1 FROM portal_schema_migrations WHERE version = $1",
        [file],
      );
      if (alreadyApplied.rowCount > 0) {
        console.log(`Already applied ${file}`);
        continue;
      }

      const sql = await fs.readFile(path.join(migrationsDirectory, file), "utf8");
      await client.query(sql);
      await client.query("INSERT INTO portal_schema_migrations (version) VALUES ($1)", [file]);
      console.log(`Applied ${file}`);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

runMigrations()
  .catch((error) => {
    console.error("Database migration failed:", error.code || error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
