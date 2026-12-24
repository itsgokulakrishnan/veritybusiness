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
      brand_mark: "CK",
      address: { street: "1 Test Street", city: "Test City" },
    };
    const saveProfile = async (body) => {
      const hasBrandMark = Object.hasOwn(body, "brand_mark") || Object.hasOwn(body, "brandMark");
      const brandMark = body.brand_mark ?? body.brandMark ?? "";
      return client.query(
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
          body.business_name || "Public Profile Test",
          body.description || "",
          body.category || "",
          body.website || "",
          body.public_email || "",
          body.public_phone || "",
          JSON.stringify(body.address || {}),
          hasBrandMark,
          brandMark,
        ],
      );
    };
    const savedProfile = await saveProfile(original);

    const first = await syncPublicBusinessListing(client, workspaceId, savedProfile.rows[0]);
    assert.equal(first.status, "published");
    const updatedProfile = await saveProfile({
      ...original,
      business_name: "Renamed Public Profile",
      description: "Updated published test profile.",
      brand_mark: "KA",
    });
    const updated = await syncPublicBusinessListing(client, workspaceId, updatedProfile.rows[0]);
    assert.equal(updated.slug, first.slug);
    assert.equal(updated.status, "published");

    const listings = await client.query(
      `SELECT name, slug, domain, category, location, city, description, claimed,
              mark, verified, is_sample, listing_status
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
    assert.equal(listings.rows[0].mark, "KA");
    assert.equal(listings.rows[0].verified, false);
    assert.equal(listings.rows[0].is_sample, false);
    assert.equal(listings.rows[0].listing_status, "published");

    await client.query(
      "UPDATE public.companies SET listing_status = 'hidden' WHERE workspace_id = $1",
      [workspaceId],
    );
    const hiddenProfile = await saveProfile({
      business_name: "Renamed Again",
      brand_mark: "",
    });
    const hidden = await syncPublicBusinessListing(client, workspaceId, {
      ...hiddenProfile.rows[0],
      business_name: "Renamed Again",
    });
    assert.equal(hidden.status, "hidden");
    const hiddenMark = await client.query(
      "SELECT mark FROM public.companies WHERE workspace_id = $1 AND is_sample = false",
      [workspaceId],
    );
    assert.equal(hiddenMark.rows[0].mark, "RA");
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
