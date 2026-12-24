const assert = require("node:assert/strict");
const test = require("node:test");
const { syncPublicBusinessListing } = require("../lib/public-business-listing");

test("profile saves publish one directory listing and refresh its public fields", {
  skip: process.env.FOUNDATION_INTEGRATION !== "1",
}, async () => {
  const { Pool } = require("pg");
  const { databaseUrlFromEnv } = require("../lib/database-url");
  const connectionString = databaseUrlFromEnv("DATABASE_URL");
  assert.ok(connectionString, "DATABASE_URL is required for public profile integration tests");
  const pool = new Pool({ connectionString, max: 1 });
  const client = await pool.connect();
  const suffix = `${Date.now()}-${process.pid}`;
  let transactionOpen = false;
  try {
    await client.query("BEGIN");
    transactionOpen = true;
    const workspace = await client.query(
      `INSERT INTO business_workspaces (owner_user_id, name, slug)
       VALUES ($1, $2, $3)
       RETURNING id, slug`,
      [`public-profile-${suffix}`, "Public Profile Test", `public-profile-${suffix}`],
    );
    const workspaceId = workspace.rows[0].id;
    const original = {
      business_name: "Public Profile Test",
      description: "Published test profile.",
      category: "Retail",
      website: "https://shop.example.test/about",
      address: { street: "1 Test Street", city: "Test City" },
    };

    const first = await syncPublicBusinessListing(client, workspaceId, original);
    assert.equal(first.status, "published");
    const updated = await syncPublicBusinessListing(client, workspaceId, {
      ...original,
      business_name: "Renamed Public Profile",
      description: "Updated published test profile.",
    });
    assert.equal(updated.slug, first.slug);
    assert.equal(updated.status, "published");

    const listings = await client.query(
      `SELECT name, slug, domain, category, location, city, description, claimed,
              verified, is_sample, listing_status
       FROM public.companies
       WHERE workspace_id = $1 AND is_sample = false`,
      [workspaceId],
    );
    assert.equal(listings.rowCount, 1);
    assert.equal(listings.rows[0].name, "Renamed Public Profile");
    assert.equal(listings.rows[0].slug, first.slug);
    assert.equal(listings.rows[0].domain, "shop.example.test");
    assert.equal(listings.rows[0].location, "1 Test Street");
    assert.equal(listings.rows[0].city, "Test City");
    assert.equal(listings.rows[0].description, "Updated published test profile.");
    assert.equal(listings.rows[0].claimed, true);
    assert.equal(listings.rows[0].verified, false);
    assert.equal(listings.rows[0].is_sample, false);
    assert.equal(listings.rows[0].listing_status, "published");

    await client.query(
      "UPDATE public.companies SET listing_status = 'hidden' WHERE workspace_id = $1",
      [workspaceId],
    );
    const hidden = await syncPublicBusinessListing(client, workspaceId, {
      ...original,
      business_name: "Renamed Again",
    });
    assert.equal(hidden.status, "hidden");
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
