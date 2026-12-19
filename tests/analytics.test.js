const assert = require("node:assert/strict");
const test = require("node:test");
const {
  getAnalyticsData,
  parseAnalyticsFilters,
  reportDataForType,
  sentimentForRating,
  summarizeReviewSample,
} = require("../lib/analytics");
const { toCsv, toPdf } = require("../lib/analytics-export");

test("rating sentiment uses actual review ratings and marks small samples insufficient", () => {
  assert.equal(sentimentForRating(5), "positive");
  assert.equal(sentimentForRating(4), "positive");
  assert.equal(sentimentForRating(3), "neutral");
  assert.equal(sentimentForRating(2), "negative");
  assert.equal(sentimentForRating(1), "negative");
  const analysis = summarizeReviewSample([
    { id: 1, rating: 5, body: "great quality", created_at: "2026-12-01T00:00:00Z" },
    { id: 2, rating: 1, body: "poor quality", created_at: "2026-12-02T00:00:00Z" },
  ], [], 2);
  assert.equal(analysis.sentiment.positive.count, 1);
  assert.equal(analysis.sentiment.negative.count, 1);
  assert.equal(analysis.sentiment.positive.percentage, null);
  assert.equal(analysis.sentiment.sufficientSample, false);
  assert.equal(analysis.topics.find((topic) => topic.id === "quality").mentions, 2);
});

test("topic signals include supporting reviews and compare current mentions to prior mentions", () => {
  const current = [
    { id: 1, rating: 2, body: "Delivery was late", created_at: "2026-12-01T00:00:00Z" },
    { id: 2, rating: 1, body: "Delivery delay and no tracking", created_at: "2026-12-02T00:00:00Z" },
    { id: 3, rating: 2, body: "Late delivery again", created_at: "2026-12-03T00:00:00Z" },
  ];
  const previous = [
    { id: 4, rating: 4, body: "Fast delivery", created_at: "2026-11-01T00:00:00Z" },
  ];
  const result = summarizeReviewSample(current, previous, 3);
  const delivery = result.topics.find((topic) => topic.id === "delivery");
  assert.equal(delivery.mentions, 3);
  assert.equal(delivery.previousMentions, 1);
  assert.equal(delivery.trend, "steady");
  assert.equal(delivery.sentiment.negative, 3);
  assert.equal(delivery.supportingReviews[0].id, 1);
  assert.equal(result.recurringIssues[0].label, "Delivery & fulfilment");
});

test("analytics filters reject invalid dates and entity identifiers", () => {
  assert.throws(() => parseAnalyticsFilters(new URLSearchParams({ from: "not-a-date" })), {
    status: 400,
  });
  assert.throws(() => parseAnalyticsFilters(new URLSearchParams({ from: "2026-12-02", to: "2026-12-01" })), {
    status: 400,
  });
  assert.throws(() => parseAnalyticsFilters(new URLSearchParams({ locationId: "-1" })), {
    status: 400,
  });
});

test("report CSV prevents spreadsheet formulas and PDF exports a valid document", () => {
  const report = {
    name: "Test report",
    reportType: "reputation",
    generatedAt: "2026-12-20T00:00:00Z",
    data: {
      metrics: { reviewCount: 5, periodDifference: { averageRating: -0.5 } },
      sentiment: {
        method: "rating-derived",
        positive: { count: 4, percentage: 80 },
        neutral: { count: 1, percentage: 20 },
        negative: { count: 0, percentage: 0 },
      },
    },
  };
  const csv = toCsv(report);
  assert.match(csv, /"reviewCount","5"/);
  assert.match(csv, /"averageRating","'-0\.5"/);
  const pdf = toPdf(report);
  assert.equal(pdf.subarray(0, 8).toString("ascii"), "%PDF-1.4");
  assert.match(pdf.toString("ascii"), /%%EOF/);
});

test("saved reports contain only data for the selected report type", () => {
  const analytics = {
    metrics: { reviewCount: 7 },
    sentiment: { sampleSize: 7 },
    products: [{ name: "Product A" }],
    collection: { sent: 4 },
    competitors: [],
  };
  assert.deepEqual(reportDataForType("product", analytics), {
    products: analytics.products,
    fingerprint: undefined,
    coverage: undefined,
  });
  assert.deepEqual(reportDataForType("sentiment", analytics), {
    sentiment: analytics.sentiment,
    topics: undefined,
    recurringIssues: undefined,
    sentimentTrend: undefined,
    coverage: undefined,
  });
  assert.throws(() => reportDataForType("unknown", analytics), { status: 400 });
});

test("analytics data queries enforce workspace, period and published-review scope", { skip: process.env.FOUNDATION_INTEGRATION !== "1" }, async () => {
  const { Pool } = require("pg");
  const { databaseUrlFromEnv } = require("../lib/database-url");
  const connectionString = databaseUrlFromEnv("DATABASE_URL");
  assert.ok(connectionString, "DATABASE_URL is required for analytics integration tests");
  const pool = new Pool({ connectionString, max: 1 });
  const client = await pool.connect();
  const suffix = `${Date.now()}-${process.pid}`;
  const now = new Date();
  const from = new Date(now.getTime() - 7 * 86400000);
  const to = new Date(now.getTime() + 60000);
  try {
    await client.query("BEGIN");
    const workspaceA = await client.query(
      `INSERT INTO business_workspaces (owner_user_id, name, slug)
       VALUES ($1,$2,$3) RETURNING id`,
      [`analytics-a-${suffix}`, "Analytics Test A", `analytics-a-${suffix}`],
    );
    const workspaceB = await client.query(
      `INSERT INTO business_workspaces (owner_user_id, name, slug)
       VALUES ($1,$2,$3) RETURNING id`,
      [`analytics-b-${suffix}`, "Analytics Test B", `analytics-b-${suffix}`],
    );
    const aId = workspaceA.rows[0].id;
    const bId = workspaceB.rows[0].id;
    const locationA = await client.query(
      "INSERT INTO business_locations_phase4 (workspace_id, name) VALUES ($1, $2) RETURNING id",
      [aId, `Analytics Location A ${suffix}`],
    );
    const productA = await client.query(
      "INSERT INTO business_products (workspace_id, name, status) VALUES ($1, $2, 'active') RETURNING id",
      [aId, `Analytics Product A ${suffix}`],
    );
    const productB = await client.query(
      "INSERT INTO business_products (workspace_id, name, status) VALUES ($1, $2, 'active') RETURNING id",
      [bId, `Analytics Product B ${suffix}`],
    );
    const locationB = await client.query(
      "INSERT INTO business_locations_phase4 (workspace_id, name) VALUES ($1, $2) RETURNING id",
      [bId, `Analytics Location B ${suffix}`],
    );
    await client.query(
      `INSERT INTO business_reviews (workspace_id, rating, title, body, status, created_at, product_id, location_id)
       VALUES ($1,5,'Great','Great product quality and fast delivery','published',$2,$5,$6),
             ($1,1,'Late','Late delivery and defective quality','published',$2,$5,$6),
             ($1,1,'Old','Old low rating','published',$3,NULL,NULL),
             ($1,5,'Hidden','Hidden sample must not count','hidden',$2,NULL,NULL),
             ($4,1,'Other workspace','Private other workspace review','published',$2,$7,$8)`,
      [
        aId, now, new Date(now.getTime() - 90 * 86400000), bId,
        productA.rows[0].id, locationA.rows[0].id, productB.rows[0].id, locationB.rows[0].id,
      ],
    );
    const linkedReview = await client.query(
      "SELECT id FROM business_reviews WHERE workspace_id = $1 AND title = 'Great' ORDER BY id DESC LIMIT 1",
      [aId],
    );
    await client.query(
      "INSERT INTO review_living_updates (workspace_id, review_id, body) VALUES ($1, $2, $3)",
      [aId, linkedReview.rows[0].id, "After a year, warranty support resolved a follow-up."],
    );
    await client.query(
      `INSERT INTO review_invitations
         (workspace_id, customer_name, email, phone, channel, status, sent_at, opened_at, completed_at, created_at)
       VALUES ($1, 'Analytics Customer', $2, NULL, 'email', 'completed', $3, $3, $3, $3),
              ($1, 'Analytics Customer', NULL, $4, 'sms', 'sent', $3, NULL, NULL, $3)`,
      [aId, `analytics-${suffix}@example.test`, now, `+1555${String(Date.now()).slice(-7)}`],
    );
    let queryQueue = Promise.resolve();
    const serialClient = {
      query(...args) {
        const result = queryQueue.then(() => client.query(...args));
        queryQueue = result.then(() => undefined, () => undefined);
        return result;
      },
    };
    const analytics = await getAnalyticsData(
      serialClient,
      aId,
      new URLSearchParams({ from: from.toISOString(), to: to.toISOString() }),
    );
    const otherWorkspace = await getAnalyticsData(
      serialClient,
      bId,
      new URLSearchParams({ from: from.toISOString(), to: to.toISOString() }),
    );
    assert.equal(analytics.metrics.reviewCount, 2);
    assert.equal(analytics.metrics.averageRating, 3);
    assert.equal(analytics.sentiment.positive.count, 1);
    assert.equal(analytics.sentiment.negative.count, 1);
    assert.equal(analytics.collection.invitations, 2);
    assert.equal(analytics.collection.conversionRate, 50);
    assert.equal(analytics.collection.byChannel.find((item) => item.channel === "email").conversionRate, 100);
    assert.equal(analytics.collection.byChannel.find((item) => item.channel === "sms").conversionRate, 0);
    assert.equal(analytics.topics.find((topic) => topic.id === "after_sales")?.mentions, 1);
    assert.match(analytics.topics.find((topic) => topic.id === "after_sales").supportingReviews[0].excerpt, /Living Review update/);
    assert.equal(otherWorkspace.metrics.reviewCount, 1);
    assert.equal(otherWorkspace.topics.find((topic) => topic.id === "delivery")?.mentions || 0, 0);
    const productFiltered = await getAnalyticsData(
      serialClient,
      aId,
      new URLSearchParams({
        from: from.toISOString(),
        to: to.toISOString(),
        productId: String(productA.rows[0].id),
      }),
    );
    assert.equal(productFiltered.metrics.reviewCount, 2);
    assert.equal(productFiltered.products[0].review_count, 2);
    assert.equal(productFiltered.locations[0].review_count, 2);
    await assert.rejects(
      getAnalyticsData(
        serialClient,
        aId,
        new URLSearchParams({ productId: String(productB.rows[0].id) }),
      ),
      { status: 400 },
    );
    await client.query("ROLLBACK");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
});
