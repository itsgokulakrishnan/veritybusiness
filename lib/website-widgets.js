const crypto = require("node:crypto");

const WIDGET_TYPES = Object.freeze([
  "rating_badge",
  "compact_rating",
  "review_carousel",
  "review_grid",
  "review_feed",
  "product_reviews",
  "service_reviews",
  "photo_video_reviews",
  "verified_purchase_reviews",
  "experience_summary",
  "floating_review_badge",
  "write_review_button",
  "customer_qa",
  "customer_resolution_showcase",
]);

const COLOR_PATTERN = /^#[0-9a-f]{6}$/i;
const THEMES = new Set(["light", "dark"]);
const FONTS = new Set(["system", "inter", "serif"]);
const LAYOUTS = new Set(["inline", "compact", "carousel", "grid", "feed"]);
const FILTERS = new Set(["all", "verified", "photos"]);

function widgetError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function boundedInteger(value, fallback, min, max) {
  const parsed = Number(value);
  return Number.isInteger(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

function normalizeColor(value, fallback) {
  return typeof value === "string" && COLOR_PATTERN.test(value) ? value : fallback;
}

function normalizeWidgetConfiguration(type, input = {}) {
  if (!WIDGET_TYPES.includes(type)) throw widgetError("Unsupported widget type");
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw widgetError("Widget configuration must be an object");
  }

  const scope = input.scope && typeof input.scope === "object" ? input.scope : {};
  const scopeType = ["business", "product", "service", "location"].includes(scope.type)
    ? scope.type
    : "business";
  const scopeId = scopeType === "business" ? null : Number(scope.id);
  if (scopeType !== "business" && (!Number.isSafeInteger(scopeId) || scopeId < 1)) {
    throw widgetError("Choose a valid business entity");
  }
  if (type === "product_reviews" && scopeType !== "product") {
    throw widgetError("Product review widgets require a product");
  }
  if (type === "service_reviews" && scopeType !== "service") {
    throw widgetError("Service review widgets require a service");
  }

  let reviewUrl = null;
  if (input.reviewUrl) {
    if (typeof input.reviewUrl !== "string" || input.reviewUrl.length > 2048) {
      throw widgetError("Review URL is invalid");
    }
    let parsed;
    try {
      parsed = new URL(input.reviewUrl);
    } catch {
      throw widgetError("Review URL must be a valid HTTPS URL");
    }
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
      throw widgetError("Review URL must be a valid HTTPS URL");
    }
    reviewUrl = parsed.toString();
  }
  if (type === "write_review_button" && !reviewUrl) {
    throw widgetError("Configure an HTTPS review collection URL before publishing");
  }

  const filter = FILTERS.has(input.filter) ? input.filter : "all";
  const requestedLayout = input.layout;
  const layout = LAYOUTS.has(requestedLayout)
    ? requestedLayout
    : type === "rating_badge" || type === "compact_rating" || type === "floating_review_badge"
      ? "compact"
      : type === "review_grid"
        ? "grid"
        : type === "review_feed"
          ? "feed"
          : type === "review_carousel"
            ? "carousel"
            : "inline";

  const name = typeof input.name === "string" ? input.name.trim().slice(0, 100) : "";
  const label = typeof input.label === "string" ? input.label.trim().slice(0, 80) : "";
  return {
    scope: { type: scopeType, id: scopeId },
    theme: THEMES.has(input.theme) ? input.theme : "light",
    font: FONTS.has(input.font) ? input.font : "system",
    layout,
    accentColor: normalizeColor(input.accentColor, "#3157d5"),
    backgroundColor: normalizeColor(input.backgroundColor, "#ffffff"),
    textColor: normalizeColor(input.textColor, "#202124"),
    borderRadius: boundedInteger(input.borderRadius, 12, 0, 24),
    spacing: boundedInteger(input.spacing, 16, 4, 32),
    width: boundedInteger(input.width, 720, 240, 1200),
    maxReviews: boundedInteger(input.maxReviews, 4, 1, 12),
    filter,
    label: label || (filter === "verified" ? "Verified-purchase review selection" : filter === "photos" ? "Reviews with customer media" : ""),
    name,
    reviewUrl,
    showDate: input.showDate !== false,
    showVerified: input.showVerified !== false,
    showResponses: input.showResponses !== false,
    showMedia: input.showMedia !== false,
  };
}

function normalizeWidgetDomain(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 253) {
    throw widgetError("Enter a valid website domain");
  }
  const input = value.trim();
  let parsed;
  try {
    parsed = new URL(input.includes("://") ? input : `https://${input}`);
  } catch {
    throw widgetError("Enter a valid website domain");
  }
  if (
    parsed.username ||
    parsed.password ||
    parsed.pathname !== "/" ||
    parsed.search ||
    parsed.hash ||
    (parsed.protocol !== "https:" && parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1")
  ) {
    throw widgetError("Use a domain only, without a path. HTTPS is required except for localhost testing.");
  }
  return parsed.host.toLowerCase();
}

function getWidgetSignature(secret, workspaceId, widgetId) {
  if (typeof secret !== "string" || secret.length < 32) {
    throw widgetError("WIDGET_SIGNING_SECRET must contain at least 32 characters", 503);
  }
  return crypto
    .createHmac("sha256", secret)
    .update(`${workspaceId}:${widgetId}`)
    .digest("base64url");
}

function verifyWidgetSignature(secret, workspaceId, widgetId, signature) {
  if (typeof signature !== "string") return false;
  let expected;
  try {
    expected = getWidgetSignature(secret, workspaceId, widgetId);
  } catch {
    return false;
  }
  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(signature);
  return expectedBuffer.length === actualBuffer.length &&
    crypto.timingSafeEqual(expectedBuffer, actualBuffer);
}

function createInstallationToken() {
  return crypto.randomBytes(32).toString("base64url");
}

function hashInstallationToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function verifyInstallationToken(token, expectedHash) {
  if (typeof token !== "string" || typeof expectedHash !== "string") return false;
  const actualHash = hashInstallationToken(token);
  const expected = Buffer.from(expectedHash, "hex");
  const actual = Buffer.from(actualHash, "hex");
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function widgetAvailability(metrics, products, services) {
  const hasReviews = metrics.reviewCount > 0;
  const productReviews = products.some((item) => item.review_count > 0);
  const serviceReviews = services.some((item) => item.review_count > 0);
  return WIDGET_TYPES.map((type) => {
    let available = hasReviews;
    let reason = hasReviews ? "" : "No published reviews are available yet.";
    if (type === "product_reviews") {
      available = productReviews;
      reason = available ? "" : "No active products have published reviews.";
    } else if (type === "service_reviews") {
      available = serviceReviews;
      reason = available ? "" : "No active services have published reviews.";
    } else if (type === "photo_video_reviews") {
      available = metrics.publicMediaCount > 0;
      reason = available ? "" : "No public customer review media is available.";
    } else if (type === "verified_purchase_reviews") {
      available = metrics.verifiedReviewCount > 0;
      reason = available ? "" : "No reviews have an eligible recorded verification.";
    } else if (type === "experience_summary") {
      available = metrics.experienceDimensionCount > 0;
      reason = available ? "" : "No structured customer experience feedback is available.";
    } else if (type === "customer_qa") {
      available = metrics.answeredQuestionCount > 0;
      reason = available ? "" : "No publicly answered customer questions are available.";
    } else if (type === "write_review_button") {
      available = true;
      reason = "Requires an HTTPS review collection link in the widget settings.";
    } else if (type === "customer_resolution_showcase") {
      available = false;
      reason = "Not available: customer-confirmed public resolution consent is not recorded.";
    }
    return { type, available, reason };
  });
}

async function getWidgetOptions(pool, workspaceId) {
  const [profile, products, services, locations, aggregate] = await Promise.all([
    pool.query(
      `SELECT w.id, w.slug, w.name, p.business_name
       FROM business_workspaces w
       LEFT JOIN business_profiles p ON p.workspace_id = w.id
       WHERE w.id = $1 AND w.status = 'active'`,
      [workspaceId],
    ),
    pool.query(
      `SELECT p.id, p.name, count(r.id)::int AS review_count
       FROM business_products p
       LEFT JOIN business_reviews r
         ON ((r.workspace_id = p.workspace_id AND r.product_id = p.id)
           OR EXISTS (
             SELECT 1 FROM platform_admin_catalog_listing_merges merge
             WHERE merge.status = 'active' AND merge.listing_type = 'product'
               AND merge.canonical_workspace_id = p.workspace_id AND merge.canonical_listing_id = p.id
               AND merge.source_workspace_id = r.workspace_id AND merge.source_listing_id = r.product_id
           ))
         AND r.status = 'published' AND COALESCE(r.moderation_status, 'published') = 'published'
       WHERE p.workspace_id = $1 AND p.status = 'active' AND p.admin_listing_status = 'approved'
         AND NOT EXISTS (
           SELECT 1 FROM platform_admin_catalog_listing_merges merge
           WHERE merge.status = 'active' AND merge.listing_type = 'product'
             AND merge.source_workspace_id = p.workspace_id AND merge.source_listing_id = p.id
         )
       GROUP BY p.id ORDER BY p.name, p.id`,
      [workspaceId],
    ),
    pool.query(
      `SELECT s.id, s.name, count(r.id)::int AS review_count
       FROM business_services s
       LEFT JOIN business_reviews r
         ON ((r.workspace_id = s.workspace_id AND r.service_id = s.id)
           OR EXISTS (
             SELECT 1 FROM platform_admin_catalog_listing_merges merge
             WHERE merge.status = 'active' AND merge.listing_type = 'service'
               AND merge.canonical_workspace_id = s.workspace_id AND merge.canonical_listing_id = s.id
               AND merge.source_workspace_id = r.workspace_id AND merge.source_listing_id = r.service_id
           ))
         AND r.status = 'published' AND COALESCE(r.moderation_status, 'published') = 'published'
       WHERE s.workspace_id = $1 AND s.status = 'active' AND s.admin_listing_status = 'approved'
         AND NOT EXISTS (
           SELECT 1 FROM platform_admin_catalog_listing_merges merge
           WHERE merge.status = 'active' AND merge.listing_type = 'service'
             AND merge.source_workspace_id = s.workspace_id AND merge.source_listing_id = s.id
         )
       GROUP BY s.id ORDER BY s.name, s.id`,
      [workspaceId],
    ),
    pool.query(
      `SELECT id, name FROM business_locations_phase4
       WHERE workspace_id = $1 AND status = 'active' ORDER BY name, id`,
      [workspaceId],
    ),
    pool.query(
      `SELECT
         count(*)::int AS review_count,
         count(*) FILTER (WHERE EXISTS (
           SELECT 1 FROM purchase_verifications pv
           WHERE pv.workspace_id = br.workspace_id AND pv.business_review_id = br.id
             AND pv.status = 'verified'
             AND pv.verification_method IN ('merchant_order_match', 'independent')
         ))::int AS verified_review_count,
         count(*) FILTER (WHERE EXISTS (
           SELECT 1 FROM review_media rm
           WHERE rm.workspace_id = br.workspace_id AND rm.review_id = br.id
             AND rm.visibility = 'public' AND rm.public_url LIKE 'https://%'
         ))::int AS public_media_count,
         (SELECT count(*)::int FROM business_questions q
          JOIN business_question_answers a
            ON a.workspace_id = q.workspace_id AND a.question_id = q.id AND a.status = 'published'
          WHERE q.workspace_id = $1 AND q.status = 'answered') AS answered_question_count,
         count(DISTINCT dimension.key)::int AS experience_dimension_count
       FROM business_reviews br
       LEFT JOIN LATERAL jsonb_each_text(
         CASE WHEN jsonb_typeof(br.feedback_answers) = 'object'
           THEN br.feedback_answers ELSE '{}'::jsonb END
       ) AS dimension(key, value)
         ON dimension.value ~ '^[1-5](\\.0+)?$'
       WHERE br.workspace_id = $1 AND br.status = 'published'`,
      [workspaceId],
    ),
  ]);
  if (!profile.rowCount) throw Object.assign(new Error("Workspace not found."), { status: 404 });
  const metrics = aggregate.rows[0];
  for (const key of ["review_count", "verified_review_count", "public_media_count", "answered_question_count", "experience_dimension_count"]) {
    metrics[key] = Number(metrics[key]) || 0;
  }
  const availability = widgetAvailability({
    reviewCount: metrics.review_count,
    verifiedReviewCount: metrics.verified_review_count,
    publicMediaCount: metrics.public_media_count,
    answeredQuestionCount: metrics.answered_question_count,
    experienceDimensionCount: metrics.experience_dimension_count,
  }, products.rows, services.rows);
  return {
    workspace: profile.rows[0],
    products: products.rows,
    services: services.rows,
    locations: locations.rows,
    metrics: {
      reviewCount: metrics.review_count,
      verifiedReviewCount: metrics.verified_review_count,
      publicMediaCount: metrics.public_media_count,
      answeredQuestionCount: metrics.answered_question_count,
      experienceDimensionCount: metrics.experience_dimension_count,
    },
    types: availability,
    signingConfigured: typeof process.env.WIDGET_SIGNING_SECRET === "string" &&
      process.env.WIDGET_SIGNING_SECRET.length >= 32,
  };
}

async function getWidgetContent(pool, workspaceId, type, configuration, publicAppUrl) {
  const config = normalizeWidgetConfiguration(type, configuration);
  const effectiveFilter = type === "verified_purchase_reviews"
    ? "verified"
    : type === "photo_video_reviews"
      ? "photos"
      : config.filter;
  const { scope } = config;
  const scopeColumns = {
    product: ["product_id", "business_products"],
    service: ["service_id", "business_services"],
    location: ["location_id", "business_locations_phase4"],
  };
  if (scope.type !== "business") {
    const [column, table] = scopeColumns[scope.type];
    const entity = await pool.query(
      `SELECT id, name FROM ${table}
       WHERE workspace_id = $1 AND id = $2 AND status = 'active'`,
      [workspaceId, scope.id],
    );
    if (!entity.rowCount) throw Object.assign(new Error("Widget data is unavailable."), { status: 404 });
  }

  const reviewFilterColumn = scope.type === "business" ? null : scopeColumns[scope.type][0];
  const whereValues = [workspaceId];
  let reviewScope = "";
  if (reviewFilterColumn) {
    whereValues.push(scope.id);
    reviewScope = ` AND br.${reviewFilterColumn} = $2`;
  }
  const questionValues = [workspaceId];
  if (scope.type === "product" || scope.type === "service") questionValues.push(scope.id);
  const questionLimit = questionValues.length + 1;
  const questionScopeClause = scope.type === "product" || scope.type === "service"
    ? ` AND q.${scopeColumns[scope.type][0]} = $2`
    : "";
  const [profile, metrics, reviews, questions, dimensions] = await Promise.all([
    pool.query(
      `SELECT w.slug, COALESCE(p.business_name, w.name) AS business_name
       FROM business_workspaces w
       LEFT JOIN business_profiles p ON p.workspace_id = w.id
       WHERE w.id = $1 AND w.status = 'active'`,
      [workspaceId],
    ),
    pool.query(
      `SELECT count(*)::int AS review_count,
              round(avg(br.rating)::numeric, 2) AS average_rating,
              count(*) FILTER (WHERE EXISTS (
                SELECT 1 FROM purchase_verifications pv
                WHERE pv.workspace_id = br.workspace_id AND pv.business_review_id = br.id
                  AND pv.status = 'verified'
                  AND pv.verification_method IN ('merchant_order_match', 'independent')
              ))::int AS verified_review_count
       FROM business_reviews br
       WHERE br.workspace_id = $1 AND br.status = 'published'${reviewScope}`,
      whereValues,
    ),
    pool.query(
      `SELECT br.id, br.rating, br.title, br.body, br.created_at,
              EXISTS (
                SELECT 1 FROM purchase_verifications pv
                WHERE pv.workspace_id = br.workspace_id AND pv.business_review_id = br.id
                  AND pv.status = 'verified'
                  AND pv.verification_method IN ('merchant_order_match', 'independent')
              ) AS verified_purchase,
              COALESCE((
                SELECT pv.verification_method FROM purchase_verifications pv
                WHERE pv.workspace_id = br.workspace_id AND pv.business_review_id = br.id
                  AND pv.status = 'verified'
                  AND pv.verification_method IN ('merchant_order_match', 'independent')
                ORDER BY pv.updated_at DESC, pv.id DESC LIMIT 1
              ), 'none') AS verification_method,
              response.body AS business_response,
              COALESCE((
                SELECT jsonb_agg(jsonb_build_object('url', rm.public_url, 'type', rm.media_type)
                                 ORDER BY rm.created_at)
                FROM review_media rm
                WHERE rm.workspace_id = br.workspace_id AND rm.review_id = br.id
                  AND rm.visibility = 'public' AND rm.public_url LIKE 'https://%'
              ), '[]'::jsonb) AS media
       FROM business_reviews br
       LEFT JOIN LATERAL (
         SELECT rr.body FROM review_responses rr
         WHERE rr.workspace_id = br.workspace_id AND rr.business_review_id = br.id
           AND rr.status = 'published'
         ORDER BY rr.published_at DESC NULLS LAST, rr.id DESC LIMIT 1
       ) response ON true
       WHERE br.workspace_id = $1 AND br.status = 'published'${reviewScope}
         AND ($${whereValues.length + 1}::text <> 'verified' OR EXISTS (
           SELECT 1 FROM purchase_verifications pv
           WHERE pv.workspace_id = br.workspace_id AND pv.business_review_id = br.id
             AND pv.status = 'verified'
             AND pv.verification_method IN ('merchant_order_match', 'independent')
         ))
         AND ($${whereValues.length + 1}::text <> 'photos' OR EXISTS (
           SELECT 1 FROM review_media rm
           WHERE rm.workspace_id = br.workspace_id AND rm.review_id = br.id
             AND rm.visibility = 'public' AND rm.public_url LIKE 'https://%'
         ))
       ORDER BY br.created_at DESC, br.id DESC LIMIT $${whereValues.length + 2}`,
      [...whereValues, effectiveFilter, config.maxReviews],
    ),
    pool.query(
      `SELECT q.id, q.question, q.product_id, q.service_id, a.body AS answer, a.published_at
       FROM business_questions q
       JOIN LATERAL (
         SELECT body, published_at FROM business_question_answers
         WHERE workspace_id = q.workspace_id AND question_id = q.id AND status = 'published'
         ORDER BY published_at DESC NULLS LAST, id DESC LIMIT 1
       ) a ON true
       WHERE q.workspace_id = $1 AND q.status = 'answered'${questionScopeClause}
       ORDER BY a.published_at DESC NULLS LAST, q.id DESC LIMIT $${questionLimit}`,
      [...questionValues, config.maxReviews],
    ),
    pool.query(
      `SELECT dimension.key AS name, round(avg((dimension.value)::numeric), 2) AS average,
              count(*)::int AS sample_size
       FROM business_reviews br
       CROSS JOIN LATERAL jsonb_each_text(
         CASE WHEN jsonb_typeof(br.feedback_answers) = 'object'
           THEN br.feedback_answers ELSE '{}'::jsonb END
       ) AS dimension(key, value)
       WHERE br.workspace_id = $1 AND br.status = 'published'${reviewScope}
         AND dimension.value ~ '^[1-5](\\.0+)?$'
       GROUP BY dimension.key ORDER BY count(*) DESC, dimension.key LIMIT 20`,
      whereValues,
    ),
  ]);
  if (!profile.rowCount) throw Object.assign(new Error("Widget data is unavailable."), { status: 404 });
  const profileUrl = `${publicAppUrl.replace(/\/+$/, "")}/api/public/profiles/${encodeURIComponent(profile.rows[0].slug)}`;
  const reviewLabel = config.filter === "verified" || type === "verified_purchase_reviews"
    ? "Verified-purchase review selection"
    : config.filter === "photos" || type === "photo_video_reviews"
      ? "Reviews with public customer media"
      : "";
  return {
    widget: { type, configuration: config },
    businessName: profile.rows[0].business_name,
    profileUrl,
    reviewUrl: config.reviewUrl,
    reviewCount: metrics.rows[0].review_count,
    averageRating: metrics.rows[0].average_rating === null ? null : Number(metrics.rows[0].average_rating),
    verifiedReviewCount: metrics.rows[0].verified_review_count,
    displayLabel: reviewLabel || config.label,
    reviews: reviews.rows.map((review) => ({
      id: review.id,
      rating: Number(review.rating),
      title: review.title,
      body: review.body,
      createdAt: review.created_at,
      verifiedPurchase: review.verified_purchase,
      verificationMethod: review.verification_method,
      businessResponse: review.business_response,
      media: Array.isArray(review.media) ? review.media : [],
      sourceUrl: `${profileUrl}#review-${review.id}`,
    })),
    questions: questions.rows,
    experienceDimensions: dimensions.rows,
  };
}

module.exports = {
  WIDGET_TYPES,
  createInstallationToken,
  getWidgetContent,
  getWidgetOptions,
  getWidgetSignature,
  hashInstallationToken,
  normalizeWidgetConfiguration,
  normalizeWidgetDomain,
  verifyInstallationToken,
  verifyWidgetSignature,
  widgetAvailability,
};
