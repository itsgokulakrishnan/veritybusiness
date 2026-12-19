const MAX_ANALYSIS_REVIEWS = 5000;
const MIN_PERCENTAGE_SAMPLE = 5;

const TOPICS = [
  {
    id: "quality",
    label: "Product quality & durability",
    patterns: [/\bquality\b/i, /\bdurable\b/i, /\bdurability\b/i, /\bdefect(?:ive)?\b/i,
      /\bbroken\b/i, /\bcraftsmanship\b/i, /\bmaterial(?:s)?\b/i, /\bstitch(?:ing)?\b/i,
      /\bfinish(?:es)?\b/i, /\bbuild\b/i],
  },
  {
    id: "value",
    label: "Value for money",
    patterns: [/\bprice\b/i, /\bpricing\b/i, /\bvalue\b/i, /\bcost\b/i, /\bworth\b/i,
      /\bexpensive\b/i, /\baffordable\b/i, /\boverpriced\b/i],
  },
  {
    id: "delivery",
    label: "Delivery & fulfilment",
    patterns: [/\bdeliver(?:y|ed|ing)\b/i, /\bship(?:ping|ped)?\b/i, /\btransit\b/i,
      /\barriv(?:e|ed|al)\b/i, /\blate\b/i, /\bdelay(?:ed|s)?\b/i, /\btracking\b/i,
      /\bpackag(?:e|ing)\b/i, /\bdispatch(?:ed)?\b/i],
  },
  {
    id: "reliability",
    label: "Reliability",
    patterns: [/\breliab(?:le|ility)\b/i, /\bmalfunction(?:ed)?\b/i, /\bconsistent(?:ly)?\b/i,
      /\bstopped working\b/i, /\bbroke\b/i, /\bfailed\b/i],
  },
  {
    id: "support",
    label: "Customer support",
    patterns: [/\bsupport\b/i, /\bhelp(?:ful)?\b/i, /\bcustomer service\b/i, /\brepresentative\b/i,
      /\bagent\b/i, /\bcontact(?:ed)?\b/i, /\bresponse\b/i],
  },
  {
    id: "returns",
    label: "Returns & refunds",
    patterns: [/\breturn(?:ed|s)?\b/i, /\brefund(?:ed|s)?\b/i, /\bexchange(?:d|s)?\b/i,
      /\breplacement\b/i],
  },
  {
    id: "after_sales",
    label: "After-sales & warranty",
    patterns: [/\bwarranty\b/i, /\brepair(?:ed|s)?\b/i, /\bmaintenance\b/i,
      /\bafter[- ]sales\b/i, /\bfollow[- ]?up\b/i, /\bcare plan\b/i],
  },
  {
    id: "professionalism",
    label: "Professionalism",
    patterns: [/\bprofessional(?:ism)?\b/i, /\bcourteous\b/i, /\brude\b/i, /\bpolite\b/i,
      /\bknowledgeable\b/i, /\bconsultant\b/i],
  },
  {
    id: "timeliness",
    label: "Timeliness",
    patterns: [/\bon time\b/i, /\btimely\b/i, /\bwait(?:ed|ing)?\b/i, /\bschedul(?:e|ed|ing)\b/i,
      /\breschedul(?:e|ed|ing)\b/i, /\bpunctual\b/i],
  },
  {
    id: "pricing",
    label: "Service pricing",
    patterns: [/\bquote\b/i, /\bcharged\b/i, /\binvoice\b/i, /\bfee\b/i, /\brate\b/i],
  },
];

function sentimentForRating(rating) {
  const value = Number(rating);
  if (!Number.isFinite(value)) return "unclassified";
  if (value >= 4) return "positive";
  if (value <= 2) return "negative";
  return "neutral";
}

function percentage(count, total) {
  return total >= MIN_PERCENTAGE_SAMPLE ? Math.round((count / total) * 1000) / 10 : null;
}

function excerpt(review) {
  const text = `${review.title || ""} ${review.body || ""} ${review.living_update ? `Living Review update: ${review.living_update}` : ""}`
    .replace(/\s+/g, " ").trim();
  return text.length > 240 ? `${text.slice(0, 237)}...` : text;
}

function matchingTopics(review) {
  const text = `${review.title || ""} ${review.body || ""} ${review.living_update || ""}`;
  return TOPICS.filter((topic) => topic.patterns.some((pattern) => pattern.test(text)));
}

function summarizeTopics(currentReviews, previousReviews = []) {
  return TOPICS.map((topic) => {
    const current = currentReviews.filter((review) => matchingTopics(review).includes(topic));
    const previous = previousReviews.filter((review) => matchingTopics(review).includes(topic));
    const sentimentCounts = { positive: 0, neutral: 0, negative: 0 };
    current.forEach((review) => {
      const sentiment = sentimentForRating(review.rating);
      if (sentimentCounts[sentiment] !== undefined) sentimentCounts[sentiment] += 1;
    });
    const total = current.length;
    const prevTotal = previous.length;
    const change = total - prevTotal;
    let trend = "steady";
    if (total >= 3 && prevTotal === 0) trend = "emerging";
    else if (prevTotal >= 3 && total > prevTotal * 1.25) trend = "increasing";
    else if (prevTotal >= 3 && total < prevTotal * 0.75) trend = "declining";
    const ratings = current.map((review) => Number(review.rating)).filter(Number.isFinite);
    return {
      id: topic.id,
      label: topic.label,
      mentions: total,
      previousMentions: prevTotal,
      change,
      trend,
      averageRating: ratings.length
        ? Math.round((ratings.reduce((sum, value) => sum + value, 0) / ratings.length) * 100) / 100
        : null,
      sentiment: {
        ...sentimentCounts,
        positivePercent: percentage(sentimentCounts.positive, total),
        neutralPercent: percentage(sentimentCounts.neutral, total),
        negativePercent: percentage(sentimentCounts.negative, total),
      },
      supportingReviews: current.slice(0, 3).map((review) => ({
        id: review.id,
        rating: Number(review.rating),
        createdAt: review.created_at,
        excerpt: excerpt(review),
        product: review.product_name || null,
        service: review.service_name || null,
        location: review.location_name || null,
      })),
    };
  }).filter((topic) => topic.mentions > 0);
}

function summarizeSentiment(reviews) {
  const counts = { positive: 0, neutral: 0, negative: 0 };
  reviews.forEach((review) => {
    const sentiment = sentimentForRating(review.rating);
    if (counts[sentiment] !== undefined) counts[sentiment] += 1;
  });
  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
  return {
    method: "rating-derived",
    sampleSize: total,
    minimumSampleSize: MIN_PERCENTAGE_SAMPLE,
    sufficientSample: total >= MIN_PERCENTAGE_SAMPLE,
    positive: { count: counts.positive, percentage: percentage(counts.positive, total) },
    neutral: { count: counts.neutral, percentage: percentage(counts.neutral, total) },
    negative: { count: counts.negative, percentage: percentage(counts.negative, total) },
  };
}

function summarizeFingerprint(reviews) {
  return TOPICS.map((topic) => {
    const related = reviews.filter((review) => matchingTopics(review).includes(topic));
    const ratings = related.map((review) => Number(review.rating)).filter(Number.isFinite);
    const sentiments = summarizeSentiment(related);
    return {
      id: topic.id,
      label: topic.label,
      reviewCount: related.length,
      averageRating: ratings.length
        ? Math.round((ratings.reduce((sum, value) => sum + value, 0) / ratings.length) * 100) / 100
        : null,
      sentiment: sentiments,
      evidence: related.slice(0, 3).map((review) => ({
        id: review.id,
        rating: Number(review.rating),
        excerpt: excerpt(review),
      })),
    };
  }).filter((dimension) => dimension.reviewCount > 0);
}

function summarizeSentimentTrend(reviews) {
  const buckets = new Map();
  reviews.forEach((review) => {
    const date = new Date(review.created_at);
    if (!Number.isFinite(date.getTime())) return;
    const weekday = date.getUTCDay();
    date.setUTCDate(date.getUTCDate() - weekday);
    const key = date.toISOString().slice(0, 10);
    if (!buckets.has(key)) buckets.set(key, { week: key, positive: 0, neutral: 0, negative: 0, reviews: 0 });
    const bucket = buckets.get(key);
    const sentiment = sentimentForRating(review.rating);
    if (bucket[sentiment] !== undefined) bucket[sentiment] += 1;
    bucket.reviews += 1;
  });
  return [...buckets.values()].sort((a, b) => a.week.localeCompare(b.week));
}

function summarizeReviewSample(reviews, previousReviews, totalReviews) {
  const sentiment = summarizeSentiment(reviews);
  const topics = summarizeTopics(reviews, previousReviews)
    .sort((a, b) => b.mentions - a.mentions || a.label.localeCompare(b.label));
  const recurringIssues = topics
    .filter((topic) => topic.sentiment.negative > 0)
    .sort((a, b) => b.sentiment.negative - a.sentiment.negative || b.mentions - a.mentions);
  return {
    sentiment,
    topics,
    fingerprint: summarizeFingerprint(reviews),
    sentimentTrend: summarizeSentimentTrend(reviews),
    recurringIssues,
    coverage: {
      analyzedReviews: reviews.length,
      totalReviews,
      sampled: reviews.length < totalReviews,
      percentage: totalReviews ? Math.round((reviews.length / totalReviews) * 1000) / 10 : 0,
      method: "Most recent published reviews, capped at 5,000.",
    },
  };
}

function reportDataForType(reportType, analytics) {
  const keysByType = {
    reputation: ["metrics", "trend", "ratingDistribution", "collection", "issues", "coverage"],
    sentiment: ["sentiment", "topics", "recurringIssues", "sentimentTrend", "coverage"],
    product: ["products", "fingerprint", "coverage"],
    service: ["services", "fingerprint", "coverage"],
    location: ["locations", "fingerprint", "coverage"],
    issues: ["issues", "recurringIssues", "topics", "coverage"],
    collection: ["collection"],
    competitors: ["competitors"],
  };
  const keys = keysByType[reportType];
  if (!keys) {
    const error = new Error("Unsupported report type.");
    error.status = 400;
    throw error;
  }
  return Object.fromEntries(keys.map((key) => [key, analytics[key]]));
}

function numericId(value, key) {
  if (value === undefined || value === null || value === "") return null;
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) {
    const error = new Error(`${key} must be a positive integer.`);
    error.status = 400;
    throw error;
  }
  return id;
}

function parsedDate(value, label) {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    const error = new Error(`${label} must be a valid date.`);
    error.status = 400;
    throw error;
  }
  return date;
}

function parseAnalyticsFilters(query, now = new Date()) {
  const to = parsedDate(query.get("to"), "End date") || now;
  const from = parsedDate(query.get("from"), "Start date") || new Date(to.getTime() - 90 * 86400000);
  if (from > to) {
    const error = new Error("Start date must be on or before end date.");
    error.status = 400;
    throw error;
  }
  const duration = Math.max(1, to.getTime() - from.getTime() + 1);
  const compareFrom = parsedDate(query.get("compareFrom"), "Comparison start date") ||
    new Date(from.getTime() - duration);
  const compareTo = parsedDate(query.get("compareTo"), "Comparison end date") ||
    new Date(from.getTime() - 1);
  if (compareFrom > compareTo) {
    const error = new Error("Comparison start date must be on or before its end date.");
    error.status = 400;
    throw error;
  }
  return {
    from,
    to,
    compareFrom,
    compareTo,
    locationId: numericId(query.get("locationId"), "Location"),
    productId: numericId(query.get("productId"), "Product"),
    serviceId: numericId(query.get("serviceId"), "Service"),
  };
}

function buildReviewWhere(workspaceId, filters, from, to, startIndex = 1) {
  const values = [workspaceId, from, to];
  const clauses = [
    `br.workspace_id = $${startIndex}`,
    "br.status = 'published'",
    `br.created_at >= $${startIndex + 1}::timestamptz`,
    `br.created_at <= $${startIndex + 2}::timestamptz`,
  ];
  for (const [field, value] of [
    ["location_id", filters.locationId],
    ["product_id", filters.productId],
    ["service_id", filters.serviceId],
  ]) {
    if (value) {
      values.push(value);
      clauses.push(`br.${field} = $${startIndex + values.length - 1}`);
    }
  }
  return { values, where: clauses.join(" AND ") };
}

async function assertFilterInWorkspace(pool, workspaceId, filters) {
  for (const [table, column, value, label] of [
    ["business_locations_phase4", "locationId", filters.locationId, "Location"],
    ["business_products", "productId", filters.productId, "Product"],
    ["business_services", "serviceId", filters.serviceId, "Service"],
  ]) {
    if (!value) continue;
    const result = await pool.query(
      `SELECT 1 FROM ${table} WHERE workspace_id = $1 AND id = $2`,
      [workspaceId, value],
    );
    if (!result.rowCount) {
      const error = new Error(`${label} was not found in this workspace.`);
      error.status = 400;
      throw error;
    }
  }
}

async function reviewMetrics(pool, workspaceId, filters, from, to) {
  const { values, where } = buildReviewWhere(workspaceId, filters, from, to);
  const result = await pool.query(
    `SELECT count(*)::int AS review_count,
            round(avg(br.rating)::numeric, 2) AS average_rating,
            count(*) FILTER (WHERE br.is_verified)::int AS verified_count,
            count(*) FILTER (WHERE response.responded_at IS NOT NULL)::int AS responded_count,
            round(avg(extract(epoch FROM (response.responded_at - br.created_at)) / 60)
              FILTER (WHERE response.responded_at IS NOT NULL)::numeric, 1) AS average_response_minutes
     FROM business_reviews br
     LEFT JOIN LATERAL (
       SELECT min(COALESCE(rr.published_at, rr.created_at)) AS responded_at
       FROM review_responses rr
       WHERE rr.workspace_id = br.workspace_id AND rr.status = 'published'
         AND (rr.business_review_id = br.id OR
              (rr.business_review_id IS NULL AND rr.review_record_id = br.legacy_record_id))
     ) response ON true
     WHERE ${where}`,
    values,
  );
  const row = result.rows[0];
  const count = Number(row.review_count) || 0;
  const verified = Number(row.verified_count) || 0;
  const responded = Number(row.responded_count) || 0;
  return {
    reviewCount: count,
    averageRating: row.average_rating === null ? null : Number(row.average_rating),
    verifiedCount: verified,
    verifiedPercentage: count ? Math.round((verified / count) * 1000) / 10 : null,
    respondedCount: responded,
    unansweredCount: Math.max(0, count - responded),
    responseRate: count ? Math.round((responded / count) * 1000) / 10 : null,
    averageResponseMinutes: row.average_response_minutes === null ? null : Number(row.average_response_minutes),
  };
}

async function trendData(pool, workspaceId, filters, from, to) {
  const { values, where } = buildReviewWhere(workspaceId, filters, from, to);
  const durationDays = (to.getTime() - from.getTime()) / 86400000;
  const bucket = durationDays <= 45 ? "day" : durationDays <= 400 ? "week" : "month";
  const result = await pool.query(
    `SELECT date_trunc('${bucket}', br.created_at) AS period,
            count(*)::int AS reviews,
            round(avg(br.rating)::numeric, 2) AS average_rating,
            count(*) FILTER (WHERE br.is_verified)::int AS verified_count
     FROM business_reviews br
     WHERE ${where}
     GROUP BY date_trunc('${bucket}', br.created_at)
     ORDER BY period`,
    values,
  );
  return result.rows;
}

async function ratingDistribution(pool, workspaceId, filters, from, to) {
  const { values, where } = buildReviewWhere(workspaceId, filters, from, to);
  const result = await pool.query(
    `SELECT rating::numeric AS rating, count(*)::int AS count
     FROM business_reviews br WHERE ${where}
     GROUP BY rating ORDER BY rating DESC`,
    values,
  );
  return result.rows;
}

async function entityPerformance(pool, workspaceId, filters, from, to, type) {
  const definitions = {
    products: { table: "business_products", id: "product_id", name: "name", active: "status <> 'archived'" },
    services: { table: "business_services", id: "service_id", name: "name", active: "status <> 'archived'" },
    locations: { table: "business_locations_phase4", id: "location_id", name: "name", active: "status = 'active'" },
  };
  const definition = definitions[type];
  const { values, where } = buildReviewWhere(workspaceId, filters, from, to);
  const result = await pool.query(
    `SELECT entity.id, entity.${definition.name} AS name,
            count(br.id)::int AS review_count,
            round(avg(br.rating)::numeric, 2) AS average_rating,
            count(br.id) FILTER (WHERE br.is_verified)::int AS verified_count,
            count(br.id) FILTER (WHERE EXISTS (
              SELECT 1 FROM review_responses rr
              WHERE rr.workspace_id = br.workspace_id AND rr.status = 'published'
                AND (rr.business_review_id = br.id OR
                     (rr.business_review_id IS NULL AND rr.review_record_id = br.legacy_record_id))
            ))::int AS responded_count
     FROM business_reviews br
     JOIN ${definition.table} entity ON entity.workspace_id = br.workspace_id
       AND entity.id = br.${definition.id} AND entity.${definition.active}
     WHERE ${where}
     GROUP BY entity.id, entity.${definition.name}
     ORDER BY review_count DESC, name ASC LIMIT 100`,
    values,
  );
  return result.rows.map((row) => {
    const count = Number(row.review_count);
    const responded = Number(row.responded_count);
    return {
      ...row,
      review_count: count,
      average_rating: row.average_rating === null ? null : Number(row.average_rating),
      verified_percentage: count ? Math.round((Number(row.verified_count) / count) * 1000) / 10 : null,
      response_rate: count ? Math.round((responded / count) * 1000) / 10 : null,
    };
  });
}

async function issueMetrics(pool, workspaceId, filters, from, to) {
  const values = [workspaceId, from, to];
  const clauses = ["ci.workspace_id = $1", "ci.created_at >= $2::timestamptz", "ci.created_at <= $3::timestamptz"];
  for (const [field, value] of [
    ["location_id", filters.locationId],
    ["product_id", filters.productId],
    ["service_id", filters.serviceId],
  ]) {
    if (value) {
      values.push(value);
      clauses.push(`br.${field} = $${values.length}`);
    }
  }
  const result = await pool.query(
    `SELECT count(*)::int AS issue_count,
            count(*) FILTER (WHERE ci.status = 'resolved')::int AS business_resolved_count,
            count(*) FILTER (WHERE ci.customer_confirmed_at IS NOT NULL)::int AS customer_confirmed_count,
            round(avg(extract(epoch FROM (ci.business_resolved_at - ci.created_at)) / 3600)
              FILTER (WHERE ci.business_resolved_at IS NOT NULL)::numeric, 1) AS average_resolution_hours
     FROM customer_issues ci
     LEFT JOIN business_reviews br
       ON br.workspace_id = ci.workspace_id AND br.id = ci.business_review_id
     WHERE ${clauses.join(" AND ")}`,
    values,
  );
  const row = result.rows[0];
  const count = Number(row.issue_count) || 0;
  const resolved = Number(row.business_resolved_count) || 0;
  const confirmed = Number(row.customer_confirmed_count) || 0;
  return {
    issueCount: count,
    businessResolvedCount: resolved,
    businessResolutionRate: count ? Math.round((resolved / count) * 1000) / 10 : null,
    customerConfirmedCount: confirmed,
    customerConfirmationRate: count ? Math.round((confirmed / count) * 1000) / 10 : null,
    averageResolutionHours: row.average_resolution_hours === null ? null : Number(row.average_resolution_hours),
    resolutionDefinition: "Business resolution and customer-confirmed resolution are reported separately.",
  };
}

async function reviewTextSample(pool, workspaceId, filters, from, to) {
  const { values, where } = buildReviewWhere(workspaceId, filters, from, to);
  const result = await pool.query(
    `SELECT br.id, br.rating, br.title, br.body, br.created_at,
            br.product_id, p.name AS product_name,
            br.service_id, s.name AS service_name,
            br.location_id, l.name AS location_name,
            living.living_update
     FROM business_reviews br
     LEFT JOIN business_products p ON p.workspace_id = br.workspace_id AND p.id = br.product_id
     LEFT JOIN business_services s ON s.workspace_id = br.workspace_id AND s.id = br.service_id
     LEFT JOIN business_locations_phase4 l ON l.workspace_id = br.workspace_id AND l.id = br.location_id
     LEFT JOIN LATERAL (
       SELECT left(lu.body, 1200) AS living_update
       FROM review_living_updates lu
       WHERE lu.workspace_id = br.workspace_id AND lu.review_id = br.id
       ORDER BY lu.created_at DESC, lu.id DESC
       LIMIT 1
     ) living ON true
     WHERE ${where}
     ORDER BY br.created_at DESC, br.id DESC LIMIT $${values.length + 1}`,
    [...values, MAX_ANALYSIS_REVIEWS],
  );
  return result.rows;
}

async function collectionMetrics(pool, workspaceId, filters, from, to) {
  const [result, channelResult] = await Promise.all([
    pool.query(
      `SELECT count(*)::int AS invitations,
            count(*) FILTER (WHERE sent_at IS NOT NULL)::int AS sent,
            count(*) FILTER (WHERE status IN ('delivered','opened','completed'))::int AS delivered,
            count(*) FILTER (WHERE opened_at IS NOT NULL)::int AS opened,
            count(*) FILTER (WHERE completed_at IS NOT NULL)::int AS completed
       FROM review_invitations
       WHERE workspace_id = $1 AND created_at >= $2::timestamptz AND created_at <= $3::timestamptz`,
      [workspaceId, from, to],
    ),
    pool.query(
      `SELECT channel,
              count(*)::int AS invitations,
              count(*) FILTER (WHERE sent_at IS NOT NULL)::int AS sent,
              count(*) FILTER (WHERE status IN ('delivered','opened','completed'))::int AS delivered,
              count(*) FILTER (WHERE opened_at IS NOT NULL)::int AS opened,
              count(*) FILTER (WHERE completed_at IS NOT NULL)::int AS completed
       FROM review_invitations
       WHERE workspace_id = $1 AND created_at >= $2::timestamptz AND created_at <= $3::timestamptz
       GROUP BY channel ORDER BY channel`,
      [workspaceId, from, to],
    ),
  ]);
  const row = result.rows[0];
  const sent = Number(row.sent) || 0;
  const completed = Number(row.completed) || 0;
  return {
    invitations: Number(row.invitations) || 0,
    sent,
    delivered: Number(row.delivered) || 0,
    opened: Number(row.opened) || 0,
    completed,
    conversionRate: sent ? Math.round((completed / sent) * 1000) / 10 : null,
    byChannel: channelResult.rows.map((channel) => {
      const channelSent = Number(channel.sent) || 0;
      const channelCompleted = Number(channel.completed) || 0;
      return {
        ...channel,
        invitations: Number(channel.invitations) || 0,
        sent: channelSent,
        delivered: Number(channel.delivered) || 0,
        opened: Number(channel.opened) || 0,
        completed: channelCompleted,
        conversionRate: channelSent ? Math.round((channelCompleted / channelSent) * 1000) / 10 : null,
      };
    }),
  };
}

async function filterOptions(pool, workspaceId) {
  const [locations, products, services, competitors] = await Promise.all([
    pool.query(
      "SELECT id, name FROM business_locations_phase4 WHERE workspace_id=$1 AND status='active' ORDER BY name",
      [workspaceId],
    ),
    pool.query(
      "SELECT id, name FROM business_products WHERE workspace_id=$1 AND status <> 'archived' ORDER BY name LIMIT 500",
      [workspaceId],
    ),
    pool.query(
      "SELECT id, name FROM business_services WHERE workspace_id=$1 AND status <> 'archived' ORDER BY name LIMIT 500",
      [workspaceId],
    ),
    pool.query(
      "SELECT id, name, website, status FROM business_competitors WHERE workspace_id=$1 ORDER BY name LIMIT 200",
      [workspaceId],
    ),
  ]);
  return {
    locations: locations.rows,
    products: products.rows,
    services: services.rows,
    competitors: competitors.rows.map((competitor) => ({
      ...competitor,
      dataAvailable: false,
      dataNote: "No authorized public competitor data source is configured.",
    })),
  };
}

async function getAnalyticsData(pool, workspaceId, query) {
  const filters = parseAnalyticsFilters(query);
  await assertFilterInWorkspace(pool, workspaceId, filters);
  const [
    metrics,
    previousMetrics,
    trend,
    distribution,
    productPerformance,
    servicePerformance,
    locationPerformance,
    issues,
    currentSample,
    previousSample,
    collection,
    options,
  ] = await Promise.all([
    reviewMetrics(pool, workspaceId, filters, filters.from, filters.to),
    reviewMetrics(pool, workspaceId, filters, filters.compareFrom, filters.compareTo),
    trendData(pool, workspaceId, filters, filters.from, filters.to),
    ratingDistribution(pool, workspaceId, filters, filters.from, filters.to),
    entityPerformance(pool, workspaceId, filters, filters.from, filters.to, "products"),
    entityPerformance(pool, workspaceId, filters, filters.from, filters.to, "services"),
    entityPerformance(pool, workspaceId, filters, filters.from, filters.to, "locations"),
    issueMetrics(pool, workspaceId, filters, filters.from, filters.to),
    reviewTextSample(pool, workspaceId, filters, filters.from, filters.to),
    reviewTextSample(pool, workspaceId, filters, filters.compareFrom, filters.compareTo),
    collectionMetrics(pool, workspaceId, filters, filters.from, filters.to),
    filterOptions(pool, workspaceId),
  ]);
  const analysis = summarizeReviewSample(currentSample, previousSample, metrics.reviewCount);
  const periodDifference = {};
  for (const key of ["reviewCount", "averageRating", "verifiedPercentage", "responseRate", "averageResponseMinutes"]) {
    const current = metrics[key];
    const previous = previousMetrics[key];
    periodDifference[key] = current === null || previous === null
      ? null
      : Math.round((current - previous) * 100) / 100;
  }
  return {
    period: {
      from: filters.from.toISOString(),
      to: filters.to.toISOString(),
      compareFrom: filters.compareFrom.toISOString(),
      compareTo: filters.compareTo.toISOString(),
    },
    filters: {
      locationId: filters.locationId,
      productId: filters.productId,
      serviceId: filters.serviceId,
    },
    metrics: { ...metrics, periodDifference },
    previousMetrics,
    trend,
    ratingDistribution: distribution,
    products: productPerformance,
    services: servicePerformance,
    locations: locationPerformance,
    issues,
    collection,
    ...analysis,
    competitors: options.competitors,
    filterOptions: {
      locations: options.locations,
      products: options.products,
      services: options.services,
    },
    aiAssistant: {
      enabled: false,
      status: "not_configured",
      message: "AI insights are disabled until an authorized provider is configured. Current insights use review ratings and transparent keyword matching.",
    },
  };
}

module.exports = {
  MAX_ANALYSIS_REVIEWS,
  MIN_PERCENTAGE_SAMPLE,
  sentimentForRating,
  percentage,
  summarizeTopics,
  summarizeSentiment,
  summarizeFingerprint,
  summarizeReviewSample,
  reportDataForType,
  parseAnalyticsFilters,
  getAnalyticsData,
};
