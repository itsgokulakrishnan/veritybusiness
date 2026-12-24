const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const test = require("node:test");

test("backfill publishes existing active profiles idempotently and resolves slug conflicts", {
  skip: process.env.FOUNDATION_INTEGRATION !== "1",
}, async () => {
  const { Pool } = require("pg");
  const { databaseUrlFromEnv } = require("../lib/database-url");
  const connectionString = databaseUrlFromEnv("DATABASE_URL");
  assert.ok(connectionString, "DATABASE_URL is required for public profile backfill integration tests");
  const pool = new Pool({ connectionString, max: 1 });
  const client = await pool.connect();
  const suffix = `${Date.now()}-${process.pid}`;
  let transactionOpen = false;
  try {
    await client.query("BEGIN");
    transactionOpen = true;
    const workspace = await client.query(
      `INSERT INTO public.business_workspaces (owner_user_id, name, slug)
       VALUES ($1, $2, $3)
       RETURNING id, slug`,
      [`public-profile-backfill-${suffix}`, "Backfill Profile Test", `backfill-profile-${suffix}`],
    );
    const { id: workspaceId, slug } = workspace.rows[0];
    await client.query(
      `INSERT INTO public.business_profiles
         (workspace_id, business_name, description, category, website, address)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [
        workspaceId,
        "Backfill Profile Test",
        "Existing public profile.",
        "Retail",
        "https://shop.example.test/about",
        JSON.stringify({ street: "1 Test Street", city: "Test City" }),
      ],
    );
    await client.query(
      `INSERT INTO public.companies
         (name, slug, domain, category, location, city, mark, description, is_sample, listing_status)
       VALUES ('Existing Company', $1, '', '', '', '', 'EC', '', false, 'published')`,
      [slug],
    );

    const migration = await fs.readFile(
      path.join(__dirname, "../migrations/027_public_business_profile_backfill.sql"),
      "utf8",
    );
    await client.query(migration);
    await client.query(migration);

    const listing = await client.query(
      `SELECT name, slug, domain, category, location, city, mark, description,
              claimed, verified, is_sample, listing_status
       FROM public.companies
       WHERE workspace_id = $1 AND is_sample = false`,
      [workspaceId],
    );
    assert.equal(listing.rowCount, 1);
    assert.equal(listing.rows[0].name, "Backfill Profile Test");
    assert.equal(listing.rows[0].slug, `${slug}-${workspaceId}`);
    assert.equal(listing.rows[0].domain, "shop.example.test");
    assert.equal(listing.rows[0].category, "Retail");
    assert.equal(listing.rows[0].location, "1 Test Street");
    assert.equal(listing.rows[0].city, "Test City");
    assert.equal(listing.rows[0].mark, "BP");
    assert.equal(listing.rows[0].description, "Existing public profile.");
    assert.equal(listing.rows[0].claimed, true);
    assert.equal(listing.rows[0].verified, false);
    assert.equal(listing.rows[0].is_sample, false);
    assert.equal(listing.rows[0].listing_status, "published");

    await client.query("ROLLBACK");
    transactionOpen = false;
  } catch (error) {
    if (transactionOpen) await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
});
