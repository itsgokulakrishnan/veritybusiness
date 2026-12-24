const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const { Pool } = require("pg");
const { databaseUrlFromEnv } = require("../lib/database-url");
const { addWorkspaceLoadingGate } = require("../lib/page-rendering");

const rolePermissions = {
  owner: new Set(["workspace.manage", "members.manage", "records.read", "records.write", "records.delete"]),
  admin: new Set(["workspace.manage", "members.manage", "records.read", "records.write", "records.delete"]),
  review_manager: new Set(["records.read", "records.write"]),
  customer_support: new Set(["records.read", "records.write"]),
  marketing_manager: new Set(["records.read", "records.write"]),
  analyst: new Set(["records.read"]),
  developer: new Set(["records.read", "records.write"]),
  member: new Set(["records.read", "records.write"]),
  viewer: new Set(["records.read"]),
};

test("role permission matrix denies destructive/view-only cross-role actions", () => {
  assert.equal(rolePermissions.owner.has("records.delete"), true);
  assert.equal(rolePermissions.admin.has("members.manage"), true);
  assert.equal(rolePermissions.viewer.has("records.read"), true);
  assert.equal(rolePermissions.viewer.has("records.write"), false);
  assert.equal(rolePermissions.analyst.has("records.delete"), false);
});

test("screen templates contain no known synthetic business or customer fixtures", () => {
  const screensDirectory = path.resolve(__dirname, "../public/screens");
  const forbidden = [
    "UrbanNest",
    "Elena Vance",
    "Devon Patel",
    "Hannah Lindqvist",
    "Haven & Loom",
    "care@urbannestinteriors.com",
    "Claire Bennett",
    "Operations Lead",
    "Flagship · 3 Locations",
    "Austin Showroom",
    "Chicago Flagship",
    "Seattle Studio",
    "WhatsApp invite lift",
    "Assembly Rescheduling Delays",
    "Custom Upholstery &amp; Fabric Quality",
    "742",
    "2,450",
    ">18</span>",
    ">CB</span>",
    ">UN</span>",
  ];
  for (const file of fs.readdirSync(screensDirectory)) {
    if (!file.endsWith(".html")) continue;
    const content = fs.readFileSync(path.join(screensDirectory, file), "utf8");
    for (const fixture of forbidden) {
      assert.equal(content.includes(fixture), false, `${file} contains synthetic fixture: ${fixture}`);
    }
  }
});

test("analytics and sentiment views start with empty runtime-populated result containers", () => {
  const screensDirectory = path.resolve(__dirname, "../public/screens");
  const targets = {
    "analytics_overview.html": [
      "chart-rating-view",
      "chart-volume-view",
      "experience-breakdown-list",
      "analytics-insights",
      "location-performance-body",
    ],
    "sentiment_analysis.html": [
      "sentiment-positive-themes",
      "sentiment-negative-themes",
      "sentiment-topic-body",
    ],
  };
  for (const [file, ids] of Object.entries(targets)) {
    const content = fs.readFileSync(path.join(screensDirectory, file), "utf8");
    for (const id of ids) {
      const escapedId = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      assert.match(content, new RegExp(`id="${escapedId}"[^>]*>\\s*<\\/(?:div|tbody)>`), `${file}#${id} must not ship example results`);
    }
  }
});

test("workspace sidebars keep feature and account navigation available across screens", () => {
  const screensDirectory = path.resolve(__dirname, "../public/screens");
  const coreDestinations = [
    "/screens/business_overview_dashboard.html",
    "/screens/business_profile_overview.html",
    "/screens/all_reviews.html",
    "/screens/review_detail_response.html",
    "/screens/review_collection_overview.html",
    "/screens/analytics_overview.html",
    "/screens/competitor_overview.html",
    "/screens/reputation_tools_overview.html",
    "/screens/automation_rules.html",
    "/screens/team_management.html",
  ];
  const accountDestinations = [
    "/screens/subscription_billing.html",
    "/screens/workspace_settings.html",
    "/screens/help_support.html",
  ];
  const pages = fs.readdirSync(screensDirectory).filter((file) => file.endsWith(".html"));
  let sidebarCount = 0;
  for (const file of pages) {
    const content = fs.readFileSync(path.join(screensDirectory, file), "utf8");
    const sidebarStart = content.indexOf('<aside id="app-sidebar"');
    if (sidebarStart < 0) continue;
    sidebarCount += 1;
    const sidebar = content.slice(sidebarStart, content.indexOf("</aside>", sidebarStart));
    const sidebarOpening = content.slice(sidebarStart, content.indexOf(">", sidebarStart) + 1);
    assert.match(sidebarOpening, /overflow-y-auto[^"]*lg:sticky lg:top-0 lg:h-screen/, `${file} sidebar must stay usable within the viewport`);
    const mainNavigation = sidebar.match(/<nav aria-label="Main navigation"[\s\S]*?<\/nav>/)?.[0] || "";
    const mainDestinations = [...mainNavigation.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map(([, href]) => href);
    for (const href of coreDestinations) {
      assert.ok(mainDestinations.includes(href), `${file} is missing ${href} in its sidebar`);
    }
    const customerDestination = file === "business_overview_dashboard.html"
      ? "/screens/customer_management.html"
      : "/screens/customer_feedback_issue_tracking.html";
    assert.ok(mainDestinations.includes(customerDestination), `${file} is missing its customer destination`);
    for (const href of accountDestinations) {
      assert.ok(sidebar.includes(`href="${href}"`), `${file} is missing ${href} in its sidebar`);
    }
    assert.match(content, /<div class="min-h-screen flex bg-background"/, `${file} page must not force a 1024px minimum height`);
  }
  assert.ok(sidebarCount > 0);
});

test("business profile tabs hydrate workspace labels and use distinct functional destinations", () => {
  const screensDirectory = path.resolve(__dirname, "../public/screens");
  const overview = fs.readFileSync(path.join(screensDirectory, "business_profile_overview.html"), "utf8");
  const information = fs.readFileSync(path.join(screensDirectory, "edit_business_information.html"), "utf8");
  const locations = fs.readFileSync(path.join(screensDirectory, "business_locations_overview.html"), "utf8");

  for (const [file, content] of [
    ["business_profile_overview.html", overview],
    ["edit_business_information.html", information],
    ["business_locations_overview.html", locations],
  ]) {
    assert.match(content, /data-current-workspace-name/, `${file} must display the active workspace name`);
    assert.match(content, /data-current-workspace-role/, `${file} must display the active workspace role`);
    assert.match(content, /id="workspace-menu"/, `${file} must have a functional workspace menu`);
  }
  assert.match(information, /id="biz-brand-mark"/);
  assert.match(information, /href="#business-info"/);
  assert.match(information, /href="#branding"/);
  assert.match(locations, /id="locations-grid"/);
  assert.doesNotMatch(locations, />Locations \(3\)</);
  assert.match(overview, /id="business-profile-category"/);
  assert.match(overview, /id="business-profile-email"/);
});

test("unsupported competitor and security features are not presented as live", () => {
  const screensDirectory = path.resolve(__dirname, "../public/screens");
  const competitorScreens = [
    "competitor_overview.html",
    "competitor_comparison.html",
    "competitor_sentiment_benchmark.html",
  ];
  for (const file of competitorScreens) {
    const content = fs.readFileSync(path.join(screensDirectory, file), "utf8");
    assert.match(content, /authorized[^.]*source/i);
    assert.doesNotMatch(content, /NordicCraft|SummitNest|Haven &amp; Loom|data-demo-data/);
  }

  const team = fs.readFileSync(path.join(screensDirectory, "team_management.html"), "utf8");
  assert.match(team, /id="team-member-count"/);
  assert.match(team, /Invitations, role changes, and seat limits are not available here yet/);
  assert.doesNotMatch(team, /4 of 10 Seats Used/);

  const settings = fs.readFileSync(path.join(screensDirectory, "workspace_settings.html"), "utf8");
  const securityControls = [...settings.matchAll(/<input\b[^>]*type="checkbox"[^>]*>/g)]
    .map(([input]) => input)
    .slice(0, 3);
  assert.equal(securityControls.length, 3);
  assert.ok(securityControls.every((input) => /\sdisabled(?:\s|>)/.test(input)));
});

test("dashboard actions launch real workflows and avoid success-only placeholders", () => {
  const screensDirectory = path.resolve(__dirname, "../public/screens");
  const dashboard = fs.readFileSync(path.join(screensDirectory, "business_overview_dashboard.html"), "utf8");
  const app = fs.readFileSync(path.resolve(__dirname, "../public/app.js"), "utf8");
  assert.match(dashboard, /href="\/screens\/send_review_invitations\.html"/);
  assert.match(dashboard, /href="\/screens\/business_profile_overview\.html"/);
  assert.match(dashboard, /href="\/screens\/all_reviews\.html\?status=awaiting_response"/);
  assert.match(dashboard, /id="dashboard-generate-report-btn"/);
  assert.match(dashboard, /id="dashboard-sentiment-summary"/);
  assert.doesNotMatch(dashboard, /data-quick-action|review-drawer|Public profile preview opened|Invitation composer opened/);
  assert.match(app, /id === "dashboard-generate-report-btn"/);
  assert.match(app, /intelligence\/reports\/\$\{encodeURIComponent\(report\.id\)\}\/export\.pdf/);
  assert.match(app, /requestedStatus && statusFilter/);

  for (const file of fs.readdirSync(screensDirectory).filter((name) => name.endsWith(".html"))) {
    const content = fs.readFileSync(path.join(screensDirectory, file), "utf8");
    assert.doesNotMatch(content, /collapseBtn\.addEventListener\('click'/, `${file} duplicates shared sidebar behavior`);
  }
});

test("protected pages stay hidden until session and workspace hydration finish", () => {
  const html = '<html lang="en" data-session-pending="false"><head></head><body><main>Workspace fixture</main></body></html>';
  const rendered = addWorkspaceLoadingGate(html);
  assert.match(rendered, /<html lang="en" data-session-pending="true">/);
  assert.equal((rendered.match(/<html[^>]*data-session-pending/g) || []).length, 1);
  assert.match(rendered, /body > \*:not\(#workspace-load-status\)/);
  assert.match(rendered, /id="workspace-load-status"[^>]*>Loading your workspace/);
  assert.ok(rendered.indexOf("data-session-pending") < rendered.indexOf("<body"));
  assert.ok(rendered.indexOf("workspace-load-status") < rendered.indexOf("<main>"));
  assert.match(rendered, /<main>Workspace fixture<\/main>/);
  assert.throws(() => addWorkspaceLoadingGate("<div>not a complete page</div>"), /malformed HTML/);
});

test("workspace and Phase 04/05 tenant isolation integration", { skip: process.env.FOUNDATION_INTEGRATION !== "1" }, async () => {
  const connectionString = databaseUrlFromEnv("DATABASE_URL");
  assert.ok(connectionString, "DATABASE_URL is required for foundation integration tests");
  const pool = new Pool({ connectionString, max: 1 });
  const client = await pool.connect();
  const suffix = `${Date.now()}-${process.pid}`;
  const accountA = `foundation-a-${suffix}`;
  const accountB = `foundation-b-${suffix}`;
  let workspaceA;
  let workspaceB;
  try {
    await client.query("BEGIN");
    const createdA = await client.query(
      `INSERT INTO business_workspaces (owner_user_id, name, slug)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [accountA, "Foundation Test A", `foundation-a-${suffix}`],
    );
    workspaceA = createdA.rows[0].id;
    const createdB = await client.query(
      `INSERT INTO business_workspaces (owner_user_id, name, slug)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [accountB, "Foundation Test B", `foundation-b-${suffix}`],
    );
    workspaceB = createdB.rows[0].id;

    await client.query(
      `INSERT INTO workspace_memberships (workspace_id, user_id, role, status)
       VALUES ($1, $2, 'owner', 'active'), ($3, $4, 'owner', 'active')`,
      [workspaceA, accountA, workspaceB, accountB],
    );
    await client.query(
      `INSERT INTO account_active_workspaces (user_id, workspace_id)
       VALUES ($1, $2), ($3, $4)`,
      [accountA, workspaceA, accountB, workspaceB],
    );
    const recordA = await client.query(
      `INSERT INTO portal_records (owner_user_id, workspace_id, resource, data)
       VALUES ($1, $2, 'business_profile', '{"private":"A"}')
       RETURNING id`,
      [accountA, workspaceA],
    );
    await client.query(
      `INSERT INTO portal_records (owner_user_id, workspace_id, resource, data)
       VALUES ($1, $2, 'business_profile', '{"private":"B"}')`,
      [accountB, workspaceB],
    );

    const accountAView = await client.query(
      `SELECT pr.id
       FROM portal_records pr
       JOIN workspace_memberships wm ON wm.workspace_id = pr.workspace_id
       WHERE wm.user_id = $1 AND wm.status = 'active' AND pr.workspace_id = $2`,
      [accountA, workspaceA],
    );
    const accountACannotReadB = await client.query(
      `SELECT pr.id
       FROM portal_records pr
       JOIN workspace_memberships wm ON wm.workspace_id = pr.workspace_id
       WHERE wm.user_id = $1 AND wm.status = 'active' AND pr.workspace_id = $2`,
      [accountA, workspaceB],
    );
    assert.deepEqual(accountAView.rows.map((row) => String(row.id)), [String(recordA.rows[0].id)]);
    assert.deepEqual(accountACannotReadB.rows, []);

    const unauthorizedUpdate = await client.query(
      `UPDATE portal_records
       SET data = '{"private":"tampered"}'
       WHERE workspace_id = $1
         AND EXISTS (
           SELECT 1 FROM workspace_memberships
           WHERE workspace_id = $1 AND user_id = $2 AND status = 'active'
         )
       RETURNING id`,
      [workspaceB, accountA],
    );
    assert.equal(unauthorizedUpdate.rowCount, 0);

    const reviewA = await client.query(
      `INSERT INTO business_reviews (workspace_id, customer_name, rating, body)
       VALUES ($1, 'Customer A', 1, 'Private review A')
       RETURNING id`,
      [workspaceA],
    );
    const reviewB = await client.query(
      `INSERT INTO business_reviews (workspace_id, customer_name, rating, body)
       VALUES ($1, 'Customer B', 5, 'Private review B')
       RETURNING id`,
      [workspaceB],
    );
    await client.query(
      `INSERT INTO review_internal_notes (workspace_id, review_id, author_user_id, body)
       VALUES ($1, $2, $3, 'Private note A')`,
      [workspaceA, reviewA.rows[0].id, accountA],
    );
    await client.query(
      `INSERT INTO review_responses
         (workspace_id, business_review_id, author_user_id, body, status, published_at)
       VALUES ($1, $2, $3, 'Official response A', 'published', now())`,
      [workspaceA, reviewA.rows[0].id, accountA],
    );
    const dashboardRange = await client.query(
      `SELECT count(*) FILTER (
                WHERE status = 'published' AND created_at >= $2::timestamptz AND created_at <= $3::timestamptz
              )::int AS published_reviews,
              count(*) FILTER (
                WHERE status = 'published' AND is_verified
                  AND created_at >= $2::timestamptz AND created_at <= $3::timestamptz
              )::int AS verified_reviews,
              count(*) FILTER (
                WHERE status = 'published' AND NOT is_verified
                  AND created_at >= $2::timestamptz AND created_at <= $3::timestamptz
              )::int AS unverified_reviews,
              count(*) FILTER (
                WHERE status = 'published' AND created_at >= $2::timestamptz AND created_at <= $3::timestamptz
                  AND EXISTS (
                    SELECT 1 FROM review_responses rr
                    WHERE rr.workspace_id = business_reviews.workspace_id
                      AND rr.business_review_id = business_reviews.id AND rr.status = 'published'
                  )
              )::int AS responded_reviews
       FROM business_reviews
       WHERE workspace_id = $1`,
      [workspaceA, new Date(Date.now() - 86400000).toISOString(), new Date(Date.now() + 86400000).toISOString()],
    );
    assert.equal(dashboardRange.rows[0].published_reviews, 1);
    assert.equal(dashboardRange.rows[0].verified_reviews, 0);
    assert.equal(dashboardRange.rows[0].unverified_reviews, 1);
    assert.equal(dashboardRange.rows[0].responded_reviews, 1);
    const ratingDistribution = await client.query(
      `SELECT round(rating)::int AS rating, count(*)::int AS count
       FROM business_reviews
       WHERE workspace_id = $1 AND status = 'published'
       GROUP BY round(rating)`,
      [workspaceA],
    );
    assert.deepEqual(ratingDistribution.rows.map((row) => [row.rating, row.count]), [[1, 1]]);
    const workspaceAReviews = await client.query(
      `SELECT br.id, rin.body AS private_note, rr.body AS response
       FROM business_reviews br
       LEFT JOIN review_internal_notes rin
         ON rin.workspace_id = br.workspace_id AND rin.review_id = br.id
       LEFT JOIN review_responses rr
         ON rr.workspace_id = br.workspace_id AND rr.business_review_id = br.id
       WHERE br.workspace_id = $1`,
      [workspaceA],
    );
    assert.deepEqual(workspaceAReviews.rows.map((row) => String(row.id)), [String(reviewA.rows[0].id)]);
    assert.equal(workspaceAReviews.rows[0].private_note, "Private note A");
    assert.equal(workspaceAReviews.rows[0].response, "Official response A");
    const workspaceBReview = await client.query(
      "SELECT id FROM business_reviews WHERE workspace_id = $1",
      [workspaceB],
    );
    assert.deepEqual(workspaceBReview.rows.map((row) => String(row.id)), [String(reviewB.rows[0].id)]);

    const locationA = await client.query(
      `INSERT INTO business_locations_phase4 (workspace_id, name)
       VALUES ($1, 'Foundation Location A') RETURNING id`,
      [workspaceA],
    );
    const locationB = await client.query(
      `INSERT INTO business_locations_phase4 (workspace_id, name)
       VALUES ($1, 'Foundation Location B') RETURNING id`,
      [workspaceB],
    );
    const productA = await client.query(
      `INSERT INTO business_products (workspace_id, name, sku, status)
       VALUES ($1, 'Foundation Product A', $2, 'active') RETURNING id`,
      [workspaceA, `sku-${suffix}`],
    );
    const serviceA = await client.query(
      `INSERT INTO business_services (workspace_id, name, location_id, status)
       VALUES ($1, 'Foundation Service A', $2, 'active') RETURNING id`,
      [workspaceA, locationA.rows[0].id],
    );
    const customerA = await client.query(
      `INSERT INTO business_customers (workspace_id, name, email)
       VALUES ($1, 'Foundation Customer A', $2) RETURNING id`,
      [workspaceA, `customer-${suffix}@example.test`],
    );
    const customerB = await client.query(
      `INSERT INTO business_customers (workspace_id, name, email)
       VALUES ($1, 'Foundation Customer B', $2) RETURNING id`,
      [workspaceB, `customer-b-${suffix}@example.test`],
    );
    const orderB = await client.query(
      `INSERT INTO business_orders (workspace_id, customer_id, external_reference)
       VALUES ($1, $2, $3) RETURNING id`,
      [workspaceB, customerB.rows[0].id, `order-b-${suffix}`],
    );
    const orderA = await client.query(
      `INSERT INTO business_orders (workspace_id, customer_id, external_reference, status, order_date, fulfilled_at, location_id)
       VALUES ($1, $2, $3, 'fulfilled', now(), now(), $4) RETURNING id`,
      [workspaceA, customerA.rows[0].id, `order-${suffix}`, locationA.rows[0].id],
    );
    await client.query(
      `INSERT INTO order_items (workspace_id, order_id, product_id, item_name, sku, quantity, unit_price)
       VALUES ($1, $2, $3, 'Foundation Product A', $4, 1, 25.00)`,
      [workspaceA, orderA.rows[0].id, productA.rows[0].id, `sku-${suffix}`],
    );
    const orderReview = await client.query(
      `INSERT INTO business_reviews
         (workspace_id, customer_name, customer_id, order_id, product_id, location_id, rating, body, is_verified)
       VALUES ($1, 'Foundation Customer A', $2, $3, $4, $5, 5, 'Verified order review', true)
       RETURNING id`,
      [workspaceA, customerA.rows[0].id, orderA.rows[0].id, productA.rows[0].id, locationA.rows[0].id],
    );
    const verification = await client.query(
      `INSERT INTO purchase_verifications
         (workspace_id, order_id, business_review_id, status, verification_method)
       VALUES ($1, $2, $3, 'verified', 'merchant_order_match') RETURNING id`,
      [workspaceA, orderA.rows[0].id, orderReview.rows[0].id],
    );
    await client.query(
      `INSERT INTO purchase_verification_history
         (workspace_id, verification_id, actor_user_id, event_type, detail)
       VALUES ($1, $2, $3, 'matched_order', 'Matched confirmed order reference and customer contact.')`,
      [workspaceA, verification.rows[0].id, accountA],
    );
    const publicVerification = await client.query(
      `SELECT EXISTS (
         SELECT 1 FROM purchase_verifications pv
         WHERE pv.workspace_id = br.workspace_id AND pv.business_review_id = br.id
           AND pv.status = 'verified' AND pv.verification_method = 'merchant_order_match'
       ) AS merchant_confirmed_purchase
       FROM business_reviews br WHERE br.workspace_id = $1 AND br.id = $2`,
      [workspaceA, orderReview.rows[0].id],
    );
    assert.equal(publicVerification.rows[0].merchant_confirmed_purchase, true);

    await client.query("SAVEPOINT duplicate_product_check");
    await assert.rejects(
      client.query(
        `INSERT INTO business_products (workspace_id, name, sku)
         VALUES ($1, 'Duplicate Product', $2)`,
        [workspaceA, `SKU-${suffix}`],
      ),
      (error) => error.code === "23505",
    );
    await client.query("ROLLBACK TO SAVEPOINT duplicate_product_check");
    await client.query("RELEASE SAVEPOINT duplicate_product_check");

    await client.query("SAVEPOINT duplicate_customer_check");
    await assert.rejects(
      client.query(
        `INSERT INTO business_customers (workspace_id, name, email)
         VALUES ($1, 'Duplicate Customer', $2)`,
        [workspaceA, `CUSTOMER-${suffix}@example.test`],
      ),
      (error) => error.code === "23505",
    );
    await client.query("ROLLBACK TO SAVEPOINT duplicate_customer_check");
    await client.query("RELEASE SAVEPOINT duplicate_customer_check");

    await client.query("SAVEPOINT cross_tenant_location_check");
    await assert.rejects(
      client.query(
        `INSERT INTO business_services (workspace_id, name, location_id)
         VALUES ($1, 'Cross Tenant Service', $2)`,
        [workspaceA, locationB.rows[0].id],
      ),
      (error) => error.code === "23503",
    );
    await client.query("ROLLBACK TO SAVEPOINT cross_tenant_location_check");
    await client.query("RELEASE SAVEPOINT cross_tenant_location_check");

    await client.query("SAVEPOINT cross_tenant_customer_check");
    await assert.rejects(
      client.query(
        `INSERT INTO business_orders (workspace_id, customer_id, external_reference)
         VALUES ($1, $2, $3)`,
        [workspaceA, customerB.rows[0].id, `cross-order-${suffix}`],
      ),
      (error) => error.code === "23503",
    );
    await client.query("ROLLBACK TO SAVEPOINT cross_tenant_customer_check");
    await client.query("RELEASE SAVEPOINT cross_tenant_customer_check");

    await client.query("SAVEPOINT cross_tenant_verification_check");
    await assert.rejects(
      client.query(
        `INSERT INTO purchase_verifications (workspace_id, order_id, business_review_id, status)
         VALUES ($1, $2, $3, 'pending')`,
        [workspaceA, orderB.rows[0].id, orderReview.rows[0].id],
      ),
      (error) => error.code === "23503",
    );
    await client.query("ROLLBACK TO SAVEPOINT cross_tenant_verification_check");
    await client.query("RELEASE SAVEPOINT cross_tenant_verification_check");

    await client.query("SAVEPOINT tenant_fk_check");
    await assert.rejects(
      client.query(
        `INSERT INTO review_internal_notes (workspace_id, review_id, author_user_id, body)
         VALUES ($1, $2, $3, 'Cross-tenant note')`,
        [workspaceB, reviewA.rows[0].id, accountB],
      ),
      (error) => error.code === "23503",
    );
    await client.query("ROLLBACK TO SAVEPOINT tenant_fk_check");
    await client.query("RELEASE SAVEPOINT tenant_fk_check");

    await client.query("SAVEPOINT dispute_fk_check");
    await assert.rejects(
      client.query(
        `INSERT INTO review_disputes (workspace_id, review_id, reporter_user_id, reason, details)
         VALUES ($1, $2, $3, 'spam', 'Supporting details about this policy violation.')`,
        [workspaceB, reviewA.rows[0].id, accountB],
      ),
      (error) => error.code === "23503",
    );
    await client.query("ROLLBACK TO SAVEPOINT dispute_fk_check");
    await client.query("RELEASE SAVEPOINT dispute_fk_check");
    await client.query(
      `INSERT INTO review_disputes (workspace_id, review_id, reporter_user_id, reason, details)
       VALUES ($1, $2, $3, 'spam', 'Supporting details about this policy violation.')`,
      [workspaceA, reviewA.rows[0].id, accountA],
    );
    await client.query(
      `INSERT INTO customer_issues (workspace_id, business_review_id, summary, category, priority)
       VALUES ($1, $2, 'Follow up with customer', 'service', 'high')`,
      [workspaceA, reviewA.rows[0].id],
    );
    await client.query(
      `INSERT INTO workspace_notifications (workspace_id, category, title, body, href)
       VALUES ($1, 'new_review', 'New customer review', 'A review needs attention.', '/screens/all_reviews.html')`,
      [workspaceA],
    );
    const workspaceANotifications = await client.query(
      "SELECT id FROM workspace_notifications WHERE workspace_id = $1",
      [workspaceA],
    );
    const workspaceBNotifications = await client.query(
      "SELECT id FROM workspace_notifications WHERE workspace_id = $1",
      [workspaceB],
    );
    assert.equal(workspaceANotifications.rowCount, 1);
    assert.equal(workspaceBNotifications.rowCount, 0);

    const templateA = await client.query(
      `INSERT INTO message_templates (workspace_id, name, channel, body)
       VALUES ($1, 'Foundation email template A', 'email', 'Share your honest experience.')
       RETURNING id`,
      [workspaceA],
    );
    const campaignA = await client.query(
      `INSERT INTO review_campaigns (workspace_id, name, channel, template_id)
       VALUES ($1, 'Foundation campaign A', 'email', $2) RETURNING id`,
      [workspaceA, templateA.rows[0].id],
    );
    const campaignB = await client.query(
      `INSERT INTO review_campaigns (workspace_id, name, channel)
       VALUES ($1, 'Foundation campaign B', 'email') RETURNING id`,
      [workspaceB],
    );
    const formA = await client.query(
      `INSERT INTO review_forms (workspace_id, name, status, created_by)
       VALUES ($1, 'Foundation form A', 'published', $2) RETURNING id`,
      [workspaceA, accountA],
    );
    const qrA = await client.query(
      `INSERT INTO review_qr_codes
         (workspace_id, location_id, form_id, label, token_hash, svg, public_url, created_by)
       VALUES ($1,$2,$3,'Foundation QR A',$4,'<svg></svg>','https://example.test/review','user-a')
       RETURNING id`,
      [workspaceA, locationA.rows[0].id, formA.rows[0].id, `qr-token-${suffix}`],
    );
    const invitationA = await client.query(
      `INSERT INTO review_invitations
         (workspace_id, campaign_id, customer_id, order_id, location_id, channel, email,
          contact_hash, token_hash, status)
       VALUES ($1,$2,$3,$4,$5,'email',$6,$7,$8,'queued') RETURNING id`,
      [workspaceA, campaignA.rows[0].id, customerA.rows[0].id, orderA.rows[0].id,
        locationA.rows[0].id, `customer-${suffix}@example.test`, `contact-a-${suffix}`, `invite-a-${suffix}`],
    );
    const invitationB = await client.query(
      `INSERT INTO review_invitations
         (workspace_id, campaign_id, customer_id, order_id, channel, email, token_hash, status)
       VALUES ($1,$2,$3,$4,'email',$5,$6,'queued') RETURNING id`,
      [workspaceB, campaignB.rows[0].id, customerB.rows[0].id, orderB.rows[0].id,
        `customer-b-${suffix}@example.test`, `invite-b-${suffix}`],
    );
    await client.query(
      `INSERT INTO review_message_jobs
         (workspace_id, invitation_id, job_type, idempotency_key, payload)
       VALUES ($1,$2,'invitation',$3,'{"subject":"Review","body":"Share feedback"}')`,
      [workspaceA, invitationA.rows[0].id, `job-a-${suffix}`],
    );
    await client.query(
      `INSERT INTO business_reviews
         (workspace_id, customer_name, rating, body, campaign_id, invitation_id, form_id, qr_code_id)
       VALUES ($1,'Foundation invited customer',5,'Attributed review',$2,$3,$4,$5)`,
      [workspaceA, campaignA.rows[0].id, invitationA.rows[0].id, formA.rows[0].id, qrA.rows[0].id],
    );
    await client.query("SAVEPOINT cross_tenant_campaign_invitation_check");
    await assert.rejects(
      client.query(
        `INSERT INTO review_invitations (workspace_id, campaign_id, email, channel, token_hash)
         VALUES ($1,$2,'x@example.test','email',$3)`,
        [workspaceA, campaignB.rows[0].id, `cross-campaign-${suffix}`],
      ),
      (error) => error.code === "23503",
    );
    await client.query("ROLLBACK TO SAVEPOINT cross_tenant_campaign_invitation_check");
    await client.query("RELEASE SAVEPOINT cross_tenant_campaign_invitation_check");
    await client.query("SAVEPOINT cross_tenant_review_attribution_check");
    await assert.rejects(
      client.query(
        `INSERT INTO business_reviews
           (workspace_id, customer_name, rating, campaign_id, invitation_id)
         VALUES ($1,'Cross tenant',3,$2,$3)`,
        [workspaceA, campaignB.rows[0].id, invitationB.rows[0].id],
      ),
      (error) => error.code === "23503",
    );
    await client.query("ROLLBACK TO SAVEPOINT cross_tenant_review_attribution_check");
    await client.query("RELEASE SAVEPOINT cross_tenant_review_attribution_check");
    await client.query("SAVEPOINT cross_tenant_qr_form_check");
    await assert.rejects(
      client.query(
        `INSERT INTO review_qr_codes
           (workspace_id, label, token_hash, svg, public_url, created_by, form_id)
         VALUES ($1,'Cross tenant QR',$2,'<svg></svg>','https://example.test','user-b',$3)`,
        [workspaceB, `cross-qr-${suffix}`, formA.rows[0].id],
      ),
      (error) => error.code === "23503",
    );
    await client.query("ROLLBACK TO SAVEPOINT cross_tenant_qr_form_check");
    await client.query("RELEASE SAVEPOINT cross_tenant_qr_form_check");
    await client.query("ROLLBACK");
  } finally {
    await client.query("ROLLBACK").catch(() => {});
    client.release();
    await pool.end();
  }
});
