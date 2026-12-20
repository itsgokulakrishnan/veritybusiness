const crypto = require("node:crypto");

const ORDER_STATUSES = new Set(["pending", "confirmed", "fulfilled", "cancelled", "refunded"]);
const AVAILABILITY = new Set(["unknown", "in_stock", "out_of_stock", "preorder", "discontinued"]);
const CONSENT_STATUSES = new Set(["unknown", "opted_in", "opted_out"]);
const LOCATION_STATUSES = new Set(["active", "inactive"]);

function sendJson(response, status, payload) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify(payload));
}

function sendCsv(response, filename, rows) {
  const escape = (value) => {
    const text = value === null || value === undefined ? "" : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  const content = rows.map((row) => row.map(escape).join(",")).join("\r\n");
  response.writeHead(200, {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="${filename}"`,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(content);
}

async function readText(request, maxBytes = 1_000_000) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBytes) {
      throw Object.assign(new Error("CSV file exceeds the 1 MB import limit."), { status: 413 });
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8").replace(/^\uFEFF/, "");
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"' && field === "") {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      row.push(field);
      if (row.some((cell) => cell.trim() !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (quoted) throw Object.assign(new Error("CSV contains an unclosed quoted field."), { status: 400 });
  row.push(field);
  if (row.some((cell) => cell.trim() !== "")) rows.push(row);
  if (!rows.length) throw Object.assign(new Error("CSV file is empty."), { status: 400 });
  const headers = rows.shift().map((header) => header.trim().toLowerCase().replaceAll(" ", "_"));
  if (headers.some((header) => !header) || new Set(headers).size !== headers.length) {
    throw Object.assign(new Error("CSV headers must be non-empty and unique."), { status: 400 });
  }
  if (rows.length > 500) throw Object.assign(new Error("CSV imports are limited to 500 rows."), { status: 413 });
  return rows.map((cells, rowIndex) => {
    if (cells.length !== headers.length) {
      throw Object.assign(new Error(`CSV row ${rowIndex + 2} has an unexpected number of columns.`), { status: 400 });
    }
    return Object.fromEntries(headers.map((header, index) => [header, cells[index].trim()]));
  });
}

function text(value, maxLength, field, { required = false } = {}) {
  if (value === undefined || value === null) value = "";
  if (typeof value !== "string") {
    throw Object.assign(new Error(`${field} must be text.`), { status: 400 });
  }
  const result = value.trim();
  if (required && !result) throw Object.assign(new Error(`${field} is required.`), { status: 400 });
  if (result.length > maxLength) {
    throw Object.assign(new Error(`${field} must be no more than ${maxLength} characters.`), { status: 400 });
  }
  return result;
}

function object(value, field) {
  if (value === undefined || value === null || value === "") return {};
  if (typeof value !== "object" || Array.isArray(value)) {
    throw Object.assign(new Error(`${field} must be an object.`), { status: 400 });
  }
  return value;
}

function stringArray(value, field, limit = 50) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > limit || value.some((entry) => typeof entry !== "string")) {
    throw Object.assign(new Error(`${field} must be a list of at most ${limit} text values.`), { status: 400 });
  }
  return [...new Set(value.map((entry) => entry.trim()).filter(Boolean))];
}

function numeric(value, field, { nullable = false, max = 9999999999 } = {}) {
  if ((value === undefined || value === null || value === "") && nullable) return null;
  const result = Number(value);
  if (!Number.isFinite(result) || result < 0 || result > max) {
    throw Object.assign(new Error(`${field} must be a non-negative number.`), { status: 400 });
  }
  return result;
}

function dateValue(value, field, { nullable = true } = {}) {
  if ((value === undefined || value === null || value === "") && nullable) return null;
  const time = Date.parse(value);
  if (!Number.isFinite(time)) throw Object.assign(new Error(`${field} must be a valid date.`), { status: 400 });
  return new Date(time).toISOString();
}

function normalizeEmail(value) {
  const result = text(value, 254, "Email").toLowerCase();
  if (result && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result)) {
    throw Object.assign(new Error("Enter a valid email address."), { status: 400 });
  }
  return result;
}

function normalizePhone(value) {
  const result = text(value, 40, "Phone");
  const digits = result.replace(/\D/g, "");
  if (result && (digits.length < 7 || digits.length > 20)) {
    throw Object.assign(new Error("Enter a valid phone number."), { status: 400 });
  }
  return result;
}

function slug(value) {
  const result = value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return result || "listing";
}

function positiveInt(value, fallback, max = 100) {
  const number = Number.parseInt(value, 10);
  return Number.isInteger(number) && number > 0 ? Math.min(number, max) : fallback;
}

function maskEmail(email) {
  if (!email) return null;
  const [name, domain] = email.split("@");
  return `${name.slice(0, 1)}***@${domain}`;
}

function maskPhone(phone) {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  return `***${digits.slice(-4)}`;
}

function pgError(response, error, fallbackMessage, logger) {
  if (error.status) {
    sendJson(response, error.status, { error: error.message });
  } else if (error.code === "23505") {
    sendJson(response, 409, { error: "This record duplicates an existing workspace entry." });
  } else if (error.code === "23503" || error.code === "23514") {
    sendJson(response, 400, { error: "The selected related record is invalid for this workspace." });
  } else {
    logger("Catalog request failed:", error.code || error.message);
    sendJson(response, 503, { error: fallbackMessage });
  }
}

async function locationScope(pool, workspaceId, userId, role) {
  if (role === "owner" || role === "admin") return null;
  const result = await pool.query(
    `SELECT count(*)::int AS total,
            count(*) FILTER (WHERE user_id = $2)::int AS assigned,
            COALESCE(array_agg(location_id) FILTER (WHERE user_id = $2), '{}') AS location_ids
     FROM workspace_location_memberships WHERE workspace_id = $1`,
    [workspaceId, userId],
  );
  if (result.rows[0].total === 0) return null;
  return result.rows[0].assigned ? result.rows[0].location_ids.map(String) : [];
}

async function validateLocations(pool, workspaceId, ids, scope) {
  if (!ids.length) return;
  if (scope && ids.some((id) => !scope.includes(String(id)))) {
    throw Object.assign(new Error("You do not have access to one or more selected locations."), { status: 403 });
  }
  const result = await pool.query(
    "SELECT id FROM business_locations_phase4 WHERE workspace_id = $1 AND id = ANY($2::bigint[])",
    [workspaceId, ids],
  );
  if (result.rowCount !== ids.length) {
    throw Object.assign(new Error("Every location must belong to this workspace."), { status: 400 });
  }
}

async function replaceAssociations(pool, workspaceId, itemId, ids, table, column) {
  await pool.query(`DELETE FROM ${table} WHERE workspace_id = $1 AND ${column} = $2`, [workspaceId, itemId]);
  if (!ids.length) return;
  const values = [];
  const placeholders = ids.map((id, index) => {
    values.push(workspaceId, itemId, id);
    const base = index * 3;
    return `($${base + 1}, $${base + 2}, $${base + 3})`;
  });
  await pool.query(
    `INSERT INTO ${table} (workspace_id, ${column}, location_id) VALUES ${placeholders.join(", ")}`,
    values,
  );
}

async function replaceScopedAssociations(pool, workspaceId, itemId, ids, table, column, scope) {
  await pool.query(
    `DELETE FROM ${table} WHERE workspace_id = $1 AND ${column} = $2 AND location_id = ANY($3::bigint[])`,
    [workspaceId, itemId, scope],
  );
  if (!ids.length) return;
  const values = [];
  const placeholders = ids.map((id, index) => {
    values.push(workspaceId, itemId, id);
    const base = index * 3;
    return `($${base + 1}, $${base + 2}, $${base + 3})`;
  });
  await pool.query(
    `INSERT INTO ${table} (workspace_id, ${column}, location_id) VALUES ${placeholders.join(", ")}`,
    values,
  );
}

async function replaceLocationAssociations(pool, workspaceId, locationId, ids, table, itemColumn) {
  await pool.query(`DELETE FROM ${table} WHERE workspace_id = $1 AND location_id = $2`, [workspaceId, locationId]);
  for (const itemId of ids) {
    await pool.query(
      `INSERT INTO ${table} (workspace_id, ${itemColumn}, location_id) VALUES ($1, $2, $3)`,
      [workspaceId, itemId, locationId],
    );
  }
}

async function saveVariants(pool, productId, variants) {
  if (variants === undefined) return;
  if (!Array.isArray(variants) || variants.length > 100) {
    throw Object.assign(new Error("Variants must be a list of at most 100 entries."), { status: 400 });
  }
  const normalized = variants.map((variant) => ({
    name: text(variant?.name, 160, "Variant name", { required: true }),
    sku: text(variant?.sku, 120, "Variant SKU") || null,
    metadata: object(variant?.metadata, "Variant metadata"),
  }));
  const skus = normalized.filter((variant) => variant.sku).map((variant) => variant.sku.toLowerCase());
  if (new Set(skus).size !== skus.length) {
    throw Object.assign(new Error("Variant SKUs must be unique within this product."), { status: 400 });
  }
  await pool.query("DELETE FROM product_variants WHERE product_id = $1", [productId]);
  for (const variant of normalized) {
    await pool.query(
      `INSERT INTO product_variants (product_id, name, sku, metadata)
       VALUES ($1, $2, $3, $4::jsonb)`,
      [productId, variant.name, variant.sku, JSON.stringify(variant.metadata)],
    );
  }
}

async function withTransaction(pool, callback) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function handlePublicCatalog(request, response, pool) {
  const match = new URL(request.url, "http://localhost").pathname.match(
    /^\/api\/public\/catalog\/(products|services)\/([a-z0-9-]+)$/,
  );
  if (!match) return false;
  if (request.method !== "GET") {
    sendJson(response, 405, { error: "Method not allowed." });
    return true;
  }
  const [, resource, publicSlug] = match;
  const table = resource === "products" ? "business_products" : "business_services";
  const subject = resource === "products" ? "product_id" : "service_id";
  const listingType = resource === "products" ? "product" : "service";
  try {
    const listing = await pool.query(
      `SELECT c.id, c.name, c.description, c.category, c.indicative_price, c.currency,
              ${resource === "products" ? "c.brand, c.model, c.images, c.availability" : "NULL::text AS brand, NULL::text AS model, '[]'::jsonb AS images, NULL::text AS availability"},
              round(avg(r.rating)::numeric, 2) AS average_rating, count(r.id)::int AS review_count
       FROM ${table} c
       LEFT JOIN business_reviews r
         ON ((r.workspace_id = c.workspace_id AND r.${subject} = c.id)
           OR EXISTS (
             SELECT 1 FROM platform_admin_catalog_listing_merges merge
             WHERE merge.status = 'active' AND merge.listing_type = '${listingType}'
               AND merge.canonical_workspace_id = c.workspace_id AND merge.canonical_listing_id = c.id
               AND merge.source_workspace_id = r.workspace_id AND merge.source_listing_id = r.${subject}
           ))
         AND r.status = 'published' AND COALESCE(r.moderation_status, 'published') = 'published'
       WHERE c.status = 'active' AND c.admin_listing_status = 'approved' AND c.public_slug = $1
         AND NOT EXISTS (
           SELECT 1 FROM platform_admin_catalog_listing_merges merge
           WHERE merge.status = 'active' AND merge.listing_type = '${listingType}'
             AND merge.source_workspace_id = c.workspace_id AND merge.source_listing_id = c.id
         )
       GROUP BY c.id`,
      [publicSlug],
    );
    if (!listing.rowCount) {
      sendJson(response, 404, { error: "This public listing is unavailable." });
      return true;
    }
    const reviews = await pool.query(
      `SELECT r.id, r.customer_name, r.rating, r.title, r.body, r.created_at,
              EXISTS (
                SELECT 1 FROM purchase_verifications pv
                WHERE pv.workspace_id = r.workspace_id AND pv.business_review_id = r.id
                  AND pv.status = 'verified' AND pv.verification_method = 'merchant_order_match'
              ) AS merchant_confirmed_purchase,
              EXISTS (
                SELECT 1 FROM purchase_verifications pv
                WHERE pv.workspace_id = r.workspace_id AND pv.business_review_id = r.id
                  AND pv.status = 'verified' AND pv.verification_method = 'independent'
              ) AS independently_verified_purchase,
              response.body AS official_response
       FROM business_reviews r
       LEFT JOIN LATERAL (
         SELECT rr.body FROM review_responses rr
         WHERE rr.workspace_id = r.workspace_id AND rr.business_review_id = r.id
           AND rr.status = 'published' AND COALESCE(rr.moderation_status, 'published') = 'published'
         ORDER BY rr.published_at DESC NULLS LAST, rr.id DESC LIMIT 1
       ) response ON true
       JOIN ${table} c ON (
         (c.workspace_id = r.workspace_id AND c.id = r.${subject})
         OR EXISTS (
           SELECT 1 FROM platform_admin_catalog_listing_merges merge
           WHERE merge.status = 'active' AND merge.listing_type = '${listingType}'
             AND merge.canonical_workspace_id = c.workspace_id AND merge.canonical_listing_id = c.id
             AND merge.source_workspace_id = r.workspace_id AND merge.source_listing_id = r.${subject}
         )
       )
       WHERE c.public_slug = $1 AND c.status = 'active' AND c.admin_listing_status = 'approved'
         AND r.status = 'published' AND COALESCE(r.moderation_status, 'published') = 'published'
         AND NOT EXISTS (
           SELECT 1 FROM platform_admin_catalog_listing_merges merge
           WHERE merge.status = 'active' AND merge.listing_type = '${listingType}'
             AND merge.source_workspace_id = c.workspace_id AND merge.source_listing_id = c.id
         )
       ORDER BY r.created_at DESC LIMIT 50`,
      [publicSlug],
    );
    const publicListing = {
      ...listing.rows[0],
      images: Array.isArray(listing.rows[0].images)
        ? listing.rows[0].images.filter((url) => typeof url === "string" && url.startsWith("https://"))
        : [],
    };
    sendJson(response, 200, { listing: publicListing, reviews: reviews.rows });
  } catch (error) {
    console.error("Public catalog read failed:", error.code || error.message);
    sendJson(response, 503, { error: "Public listing could not be loaded." });
  }
  return true;
}

async function handleCatalogRequest(request, response, dependencies) {
  const {
    pool, getUserSession, requireWorkspaceAccess, requireWorkspacePermission,
    writeAudit, writeWorkspaceNotification, isSameOriginMutation, assertEntitlement,
    logger = console.error,
  } = dependencies;
  if (!pool) return false;
  if (await handlePublicCatalog(request, response, pool)) return true;
  const pathname = new URL(request.url, "http://localhost").pathname;
  const importMatch = pathname.match(/^\/api\/workspaces\/(\d+)\/catalog\/import\/(products|customers|orders)$/);
  const routeMatch = pathname.match(
    /^\/api\/workspaces\/(\d+)\/catalog\/(locations|products|services|orders|customers|review-links|verification)(?:\/(\d+))?(?:\/(interactions|invitation))?$/,
  );
  if (!importMatch && !routeMatch) return false;
  if (request.method !== "GET" && !isSameOriginMutation(request)) {
    sendJson(response, 403, { error: "Cross-origin request rejected." });
    return true;
  }

  try {
    const session = await getUserSession(request);
    if (!session) {
      sendJson(response, 401, { error: "Sign in to manage business catalog data." });
      return true;
    }
    const workspaceId = importMatch?.[1] || routeMatch[1];
    const workspace = await requireWorkspaceAccess(pool, session.user.id, workspaceId);
    if (!workspace) {
      sendJson(response, 403, { error: "You do not have access to this workspace." });
      return true;
    }
    const permissionName = request.method === "GET" ? "records.read"
      : request.method === "DELETE" ? "records.delete" : "records.write";
    if (!await requireWorkspacePermission(pool, session.user.id, workspaceId, permissionName)) {
      sendJson(response, 403, { error: "You do not have permission for this workspace data." });
      return true;
    }
    const scope = await locationScope(pool, workspaceId, session.user.id, workspace.role);

    if (importMatch) {
      await importCsv(request, response, {
        ...dependencies, workspaceId, workspace, resource: importMatch[2], scope,
      });
      return true;
    }

    const [, , resource, id, subresource] = routeMatch;
    const query = new URL(request.url, "http://localhost").searchParams;
    if (resource === "verification") {
      await verificationRequest(request, response, {
        ...dependencies, workspaceId, userId: session.user.id, workspace, reviewId: id, scope,
      });
      return true;
    }
    if (resource === "review-links") {
      await reviewLinksRequest(request, response, {
        ...dependencies, workspaceId, userId: session.user.id, scope, query, id,
      });
      return true;
    }
    if (resource === "customers" && subresource === "interactions") {
      await customerInteractionsRequest(request, response, {
        ...dependencies, workspaceId, userId: session.user.id, customerId: id, scope,
      });
      return true;
    }
    if (resource === "orders" && subresource === "invitation") {
      await orderInvitationRequest(request, response, {
        ...dependencies, workspaceId, userId: session.user.id, orderId: id, scope,
      });
      return true;
    }
    await catalogResourceRequest(request, response, {
      ...dependencies, workspaceId, userId: session.user.id, workspace,
      resource, id, query, scope,
    });
  } catch (error) {
    pgError(response, error, "Catalog data could not be loaded or saved.", logger);
  }
  return true;
}

async function catalogResourceRequest(request, response, context) {
  const { pool, workspaceId, userId, workspace, resource, id, query, scope, writeAudit, requireWorkspacePermission } = context;
  if (resource === "customers" && id && !(await customerIsInScope(pool, workspaceId, id, scope))) {
    sendJson(response, 404, { error: "Customer not found." });
    return;
  }
  if (request.method === "GET") {
    if (resource === "customers" && !id && query.get("includeContact") === "1") {
      if (!await requireWorkspacePermission(pool, userId, workspaceId, "customers.pii.read")) {
        sendJson(response, 403, { error: "You do not have permission to access private customer contact details." });
        return;
      }
      await writeAudit(pool, {
        workspaceId, actorUserId: userId, action: "customer.contact.read",
        resource: "business_customer", resourceId: id || "",
      });
    }
    if (id) {
      await getCatalogRecord(request, response, { ...context, id });
      return;
    }
    await listCatalogRecords(request, response, context);
    return;
  }

  if (resource === "locations" && !["owner", "admin"].includes(workspace.role)) {
    sendJson(response, 403, { error: "Only workspace owners and admins can manage locations." });
    return;
  }
  if (request.method === "POST") {
    const body = await readJson(request);
    await createCatalogRecord(response, { ...context, body });
    return;
  }
  if (request.method === "PATCH" && id) {
    const body = await readJson(request);
    await updateCatalogRecord(response, { ...context, body, id });
    return;
  }
  if (request.method === "DELETE" && id) {
    await archiveCatalogRecord(response, { ...context, id });
    return;
  }
  sendJson(response, 405, { error: "Method not allowed." });
}

async function listCatalogRecords(request, response, context) {
  const { pool, workspaceId, resource, query, scope, userId } = context;
  const page = positiveInt(query.get("page"), 1, 100000);
  const exporting = query.get("export") === "csv";
  const pageSize = exporting ? 10000 : positiveInt(query.get("pageSize"), 25, 100);
  const offset = exporting ? 0 : (page - 1) * pageSize;
  const search = (query.get("search") || "").trim().slice(0, 120);
  const status = (query.get("status") || "").trim();
  const sort = (query.get("sort") || "").trim();
  const direction = query.get("direction") === "asc" ? "ASC" : "DESC";

  if (resource === "locations") {
    const result = await pool.query(
      `SELECT l.*,
              count(DISTINCT r.id)::int AS review_count,
              round(avg(r.rating) FILTER (WHERE r.status = 'published')::numeric, 2) AS average_rating,
              COALESCE((SELECT array_agg(pl.product_id) FROM product_locations pl
                        WHERE pl.workspace_id = l.workspace_id AND pl.location_id = l.id), '{}') AS product_ids,
              COALESCE((SELECT jsonb_agg(p.name ORDER BY p.name) FROM product_locations pl
                        JOIN business_products p ON p.workspace_id=pl.workspace_id AND p.id=pl.product_id
                        WHERE pl.workspace_id=l.workspace_id AND pl.location_id=l.id), '[]'::jsonb) AS product_names,
              COALESCE((SELECT array_agg(sl.service_id) FROM service_locations sl
                        WHERE sl.workspace_id = l.workspace_id AND sl.location_id = l.id), '{}') AS service_ids,
              COALESCE((SELECT jsonb_agg(s.name ORDER BY s.name) FROM service_locations sl
                        JOIN business_services s ON s.workspace_id=sl.workspace_id AND s.id=sl.service_id
                        WHERE sl.workspace_id=l.workspace_id AND sl.location_id=l.id), '[]'::jsonb) AS service_names,
              COALESCE((SELECT array_agg(wlm.user_id) FROM workspace_location_memberships wlm
                        WHERE wlm.workspace_id = l.workspace_id AND wlm.location_id = l.id), '{}') AS member_user_ids
       FROM business_locations_phase4 l
       LEFT JOIN business_reviews r ON r.workspace_id = l.workspace_id AND r.location_id = l.id
       WHERE l.workspace_id = $1 AND ($2::bigint[] IS NULL OR l.id = ANY($2))
         AND ($3 = '' OR l.status = $3)
         AND ($4 = '' OR l.name ILIKE '%' || $4 || '%' OR l.address::text ILIKE '%' || $4 || '%')
       GROUP BY l.id ORDER BY l.updated_at DESC, l.id DESC LIMIT $5 OFFSET $6`,
      [workspaceId, scope, status, search, pageSize, offset],
    );
    const count = await pool.query(
      `SELECT count(*)::int AS total FROM business_locations_phase4
       WHERE workspace_id = $1 AND ($2::bigint[] IS NULL OR id = ANY($2))
         AND ($3 = '' OR status = $3) AND ($4 = '' OR name ILIKE '%' || $4 || '%')`,
      [workspaceId, scope, status, search],
    );
    sendJson(response, 200, { locations: result.rows, pagination: { page, pageSize, total: count.rows[0].total } });
    return;
  }

  if (resource === "products" || resource === "services") {
    const products = resource === "products";
    const table = products ? "business_products" : "business_services";
    const assoc = products ? "product_locations" : "service_locations";
    const foreign = products ? "product_id" : "service_id";
    const nameSort = ["name", "category", "status", "indicative_price", "created_at"].includes(sort)
      ? sort : "updated_at";
    const categoryClause = `AND ($6 = '' OR c.category ILIKE '%' || $6 || '%')`;
    const scopeClause = `AND ($7::bigint[] IS NULL OR EXISTS (
      SELECT 1 FROM ${assoc} a WHERE a.workspace_id = c.workspace_id
        AND a.${foreign} = c.id AND a.location_id = ANY($7)))`;
    const skuSearch = products ? "OR COALESCE(c.sku, '') ILIKE '%' || $3 || '%'" : "";
    const result = await pool.query(
      `SELECT c.*,
              count(DISTINCT r.id)::int AS review_count,
              round(avg(r.rating) FILTER (WHERE r.status = 'published')::numeric, 2) AS average_rating,
              COALESCE((SELECT array_agg(a.location_id) FROM ${assoc} a
                        WHERE a.workspace_id = c.workspace_id AND a.${foreign} = c.id
                          AND ($7::bigint[] IS NULL OR a.location_id = ANY($7))), '{}') AS location_ids
              ${products ? `,
              COALESCE((SELECT jsonb_agg(jsonb_build_object('id', v.id, 'name', v.name, 'sku', v.sku)
                         ORDER BY v.id) FROM product_variants v WHERE v.product_id = c.id), '[]'::jsonb) AS variants` : ""}
       FROM ${table} c
       LEFT JOIN business_reviews r ON r.workspace_id = c.workspace_id AND r.${foreign} = c.id
       WHERE c.workspace_id = $1 AND ($2 = '' OR c.status = $2)
         AND ($3 = '' OR c.name ILIKE '%' || $3 || '%' OR COALESCE(c.description, '') ILIKE '%' || $3 || '%'
           ${skuSearch} OR COALESCE(c.category, '') ILIKE '%' || $3 || '%')
         ${categoryClause} ${scopeClause}
       GROUP BY c.id ORDER BY c.${nameSort} ${direction} NULLS LAST, c.id DESC LIMIT $4 OFFSET $5`,
      [workspaceId, status, search, pageSize, offset, query.get("category") || "", scope],
    );
    const countCategoryClause = `AND ($4 = '' OR c.category ILIKE '%' || $4 || '%')`;
    const countScopeClause = `AND ($5::bigint[] IS NULL OR EXISTS (
      SELECT 1 FROM ${assoc} a WHERE a.workspace_id = c.workspace_id
        AND a.${foreign} = c.id AND a.location_id = ANY($5)))`;
    const count = await pool.query(
      `SELECT count(*)::int AS total FROM ${table} c
       WHERE c.workspace_id = $1 AND ($2 = '' OR c.status = $2)
         AND ($3 = '' OR c.name ILIKE '%' || $3 || '%' OR COALESCE(c.description, '') ILIKE '%' || $3 || '%'
           ${products ? "OR COALESCE(c.sku, '') ILIKE '%' || $3 || '%'" : ""} OR COALESCE(c.category, '') ILIKE '%' || $3 || '%')
         ${countCategoryClause} ${countScopeClause}`,
      [workspaceId, status, search, query.get("category") || "", scope],
    );
    if (exporting) {
      if (products) {
        sendCsv(response, "verity-products.csv", [
          ["name", "brand", "description", "category", "sku", "model", "indicative_price", "currency", "availability", "status", "images", "variants", "location_ids", "external_id"],
          ...result.rows.map((row) => [
            row.name, row.brand, row.description, row.category, row.sku, row.model, row.indicative_price,
            row.currency, row.availability, row.status, (row.images || []).join("|"),
            JSON.stringify(row.variants || []), (row.location_ids || []).join("|"), row.external_id,
          ]),
        ]);
      } else {
        sendCsv(response, "verity-services.csv", [
          ["name", "description", "category", "indicative_price", "currency", "status", "location_ids", "external_id"],
          ...result.rows.map((row) => [
            row.name, row.description, row.category, row.indicative_price, row.currency,
            row.status, (row.location_ids || []).join("|"), row.external_id,
          ]),
        ]);
      }
      return;
    }
    const key = products ? "products" : "services";
    sendJson(response, 200, { [key]: result.rows, pagination: { page, pageSize, total: count.rows[0].total } });
    return;
  }

  if (resource === "orders") {
    const orderBy = {
      created_at: "o.created_at", order_date: "o.order_date", external_reference: "o.external_reference",
      status: "o.status", fulfilled_at: "o.fulfilled_at",
    }[sort] || "o.order_date";
    const where = `o.workspace_id = $1
      AND ($2 = '' OR o.status = $2)
      AND ($3 = '' OR o.external_reference ILIKE '%' || $3 || '%' OR c.name ILIKE '%' || $3 || '%')
      AND ($4::bigint[] IS NULL OR o.location_id = ANY($4))`;
    if (query.get("export") === "csv") {
      const result = await pool.query(
        `SELECT o.external_reference, o.status, o.order_date, o.fulfilled_at,
                o.source, o.currency, c.id AS customer_id, l.name AS location_name,
                (SELECT count(*)::int FROM order_items oi WHERE oi.workspace_id = o.workspace_id AND oi.order_id = o.id) AS item_count,
                EXISTS (SELECT 1 FROM business_reviews r WHERE r.workspace_id = o.workspace_id AND r.order_id = o.id) AS has_review
                ,(SELECT ri.status FROM review_invitations ri
                   WHERE ri.workspace_id=o.workspace_id AND ri.order_id=o.id
                   ORDER BY ri.created_at DESC LIMIT 1) AS invitation_status
         FROM business_orders o LEFT JOIN business_customers c ON c.workspace_id = o.workspace_id AND c.id = o.customer_id
         LEFT JOIN business_locations_phase4 l ON l.workspace_id = o.workspace_id AND l.id = o.location_id
         WHERE ${where} ORDER BY ${orderBy} ${direction}, o.id DESC`,
        [workspaceId, status, search, scope],
      );
      sendCsv(response, "verity-orders.csv", [
        ["order_reference", "status", "order_date", "fulfilled_at", "source", "currency", "customer_id", "location", "item_count", "has_review"],
        ...result.rows.map((row) => [row.external_reference, row.status, row.order_date, row.fulfilled_at, row.source, row.currency, row.customer_id, row.location_name, row.item_count, row.has_review]),
      ]);
      return;
    }
    const result = await pool.query(
      `SELECT o.id, o.external_reference, o.status, o.order_date, o.fulfilled_at,
              o.source, o.currency, o.location_id, o.created_at, o.updated_at,
              c.id AS customer_id, COALESCE(c.name, 'Customer') AS customer_name,
              (SELECT count(*)::int FROM order_items oi WHERE oi.workspace_id = o.workspace_id AND oi.order_id = o.id) AS item_count,
              EXISTS (SELECT 1 FROM business_reviews r WHERE r.workspace_id = o.workspace_id AND r.order_id = o.id) AS has_review,
              (SELECT ri.status FROM review_invitations ri WHERE ri.workspace_id=o.workspace_id AND ri.order_id=o.id
               ORDER BY ri.created_at DESC LIMIT 1) AS invitation_status
       FROM business_orders o LEFT JOIN business_customers c ON c.workspace_id = o.workspace_id AND c.id = o.customer_id
       WHERE ${where} ORDER BY ${orderBy} ${direction} NULLS LAST, o.id DESC LIMIT $5 OFFSET $6`,
      [workspaceId, status, search, scope, pageSize, offset],
    );
    const count = await pool.query(
      `SELECT count(*)::int AS total FROM business_orders o
       LEFT JOIN business_customers c ON c.workspace_id = o.workspace_id AND c.id = o.customer_id
       WHERE ${where}`,
      [workspaceId, status, search, scope],
    );
    sendJson(response, 200, { orders: result.rows, pagination: { page, pageSize, total: count.rows[0].total } });
    return;
  }

  if (resource === "customers") {
    const includePrivate = query.get("includeContact") === "1";
    const searchClause = includePrivate
      ? "COALESCE(c.name, '') ILIKE '%' || $2 || '%' OR COALESCE(c.email, '') ILIKE '%' || $2 || '%' OR COALESCE(c.phone, '') ILIKE '%' || $2 || '%'"
      : "COALESCE(c.name, '') ILIKE '%' || $2 || '%'";
    const emailSql = includePrivate
      ? "c.email"
      : "CASE WHEN c.email IS NULL THEN NULL ELSE left(c.email, 1) || '***@' || split_part(c.email, '@', 2) END";
    const phoneSql = includePrivate
      ? "c.phone"
      : "CASE WHEN c.phone IS NULL THEN NULL ELSE '***' || right(regexp_replace(c.phone, '\\D', '', 'g'), 4) END";
    const result = await pool.query(
      `SELECT c.id, c.name,
              ${emailSql} AS email, ${phoneSql} AS phone,
              ${includePrivate ? "c.consent, c.consent_status, c.source" : "c.consent_status, c.source"},
              c.erased_at, c.created_at, c.updated_at,
              count(DISTINCT o.id)::int AS order_count,
              count(DISTINCT r.id)::int AS review_count,
              count(DISTINCT i.id)::int AS invitation_count
       FROM business_customers c
       LEFT JOIN business_orders o ON o.workspace_id = c.workspace_id AND o.customer_id = c.id
         AND ($4::bigint[] IS NULL OR o.location_id = ANY($4))
        LEFT JOIN business_reviews r ON r.workspace_id = c.workspace_id AND r.customer_id = c.id
          AND ($4::bigint[] IS NULL OR r.location_id = ANY($4))
        LEFT JOIN review_invitations i ON i.workspace_id = c.workspace_id AND $4::bigint[] IS NULL
          AND ((c.email IS NOT NULL AND lower(i.email) = lower(c.email))
            OR (c.phone IS NOT NULL AND regexp_replace(i.phone, '\\D', '', 'g') = regexp_replace(c.phone, '\\D', '', 'g')))
       WHERE c.workspace_id = $1 AND ($2 = '' OR ${searchClause})
         AND ($3 = '' OR c.consent_status = $3)
          AND ($4::bigint[] IS NULL OR cardinality($4) > 0)
         AND ($4::bigint[] IS NULL OR EXISTS (
           SELECT 1 FROM business_orders scoped_order
           WHERE scoped_order.workspace_id = c.workspace_id AND scoped_order.customer_id = c.id
             AND scoped_order.location_id = ANY($4))
           OR EXISTS (
           SELECT 1 FROM business_reviews scoped_review
           WHERE scoped_review.workspace_id = c.workspace_id AND scoped_review.customer_id = c.id
             AND scoped_review.location_id = ANY($4))
           OR EXISTS (
           SELECT 1 FROM business_customer_interactions scoped_interaction
           WHERE scoped_interaction.workspace_id = c.workspace_id AND scoped_interaction.customer_id = c.id
             AND scoped_interaction.location_id = ANY($4))
           OR (NOT EXISTS (SELECT 1 FROM business_orders any_order
                WHERE any_order.workspace_id=c.workspace_id AND any_order.customer_id=c.id)
             AND NOT EXISTS (SELECT 1 FROM business_reviews any_review
                WHERE any_review.workspace_id=c.workspace_id AND any_review.customer_id=c.id)
             AND NOT EXISTS (SELECT 1 FROM business_customer_interactions any_interaction
                WHERE any_interaction.workspace_id=c.workspace_id AND any_interaction.customer_id=c.id)))
       GROUP BY c.id ORDER BY c.updated_at DESC, c.id DESC LIMIT $5 OFFSET $6`,
      [workspaceId, search, query.get("consent") || "", scope, pageSize, offset],
    );
    const count = await pool.query(
      `SELECT count(*)::int AS total FROM business_customers c
       WHERE c.workspace_id = $1 AND ($2 = '' OR ${searchClause})
         AND ($3 = '' OR c.consent_status = $3)
         AND ($4::bigint[] IS NULL OR cardinality($4) > 0)
         AND ($4::bigint[] IS NULL OR EXISTS (
           SELECT 1 FROM business_orders scoped_order
           WHERE scoped_order.workspace_id = c.workspace_id AND scoped_order.customer_id = c.id
             AND scoped_order.location_id = ANY($4))
           OR EXISTS (
           SELECT 1 FROM business_reviews scoped_review
           WHERE scoped_review.workspace_id = c.workspace_id AND scoped_review.customer_id = c.id
             AND scoped_review.location_id = ANY($4))
           OR EXISTS (
           SELECT 1 FROM business_customer_interactions scoped_interaction
           WHERE scoped_interaction.workspace_id = c.workspace_id AND scoped_interaction.customer_id = c.id
             AND scoped_interaction.location_id = ANY($4))
           OR (NOT EXISTS (SELECT 1 FROM business_orders any_order
                WHERE any_order.workspace_id=c.workspace_id AND any_order.customer_id=c.id)
             AND NOT EXISTS (SELECT 1 FROM business_reviews any_review
                WHERE any_review.workspace_id=c.workspace_id AND any_review.customer_id=c.id)
             AND NOT EXISTS (SELECT 1 FROM business_customer_interactions any_interaction
                WHERE any_interaction.workspace_id=c.workspace_id AND any_interaction.customer_id=c.id)))`,
      [workspaceId, search, query.get("consent") || "", scope],
    );
    if (query.get("export") === "csv") {
      sendCsv(response, "verity-customers.csv", [
        ["id", "name", "email", "phone", "consent_status", "order_count", "review_count", "invitation_count"],
        ...result.rows.map((row) => [row.id, row.name, row.email, row.phone, row.consent_status, row.order_count, row.review_count, row.invitation_count]),
      ]);
      return;
    }
    sendJson(response, 200, { customers: result.rows, pagination: { page, pageSize, total: count.rows[0].total } });
    return;
  }
  sendJson(response, 400, { error: "Unsupported catalog resource." });
}

async function getCatalogRecord(request, response, context) {
  const { pool, workspaceId, resource, id, scope, query, userId, requireWorkspacePermission, writeAudit } = context;
  if (resource === "customers") {
    const includeContact = query.get("includeContact") === "1";
    if (includeContact && !await requireWorkspacePermission(pool, userId, workspaceId, "customers.pii.read")) {
      sendJson(response, 403, { error: "You do not have permission to access private customer contact details." });
      return;
    }
    if (includeContact) {
      await writeAudit(pool, {
        workspaceId, actorUserId: userId, action: "customer.contact.read",
        resource: "business_customer", resourceId: id,
      });
    }
    const result = await pool.query(
      `SELECT id, name,
              ${includeContact ? "email" : "CASE WHEN email IS NULL THEN NULL ELSE left(email, 1) || '***@' || split_part(email, '@', 2) END AS email"},
              ${includeContact ? "phone" : "CASE WHEN phone IS NULL THEN NULL ELSE '***' || right(regexp_replace(phone, '\\D', '', 'g'), 4) END AS phone"},
              consent, consent_status, source, erased_at, created_at, updated_at
       FROM business_customers WHERE workspace_id = $1 AND id = $2`,
      [workspaceId, id],
    );
    if (!result.rowCount) return sendJson(response, 404, { error: "Customer not found." });
    if (query.get("history") === "1") {
      const [orders, reviews, invitations, interactions] = await Promise.all([
        pool.query("SELECT id, external_reference, status, order_date, fulfilled_at FROM business_orders WHERE workspace_id = $1 AND customer_id = $2 AND ($3::bigint[] IS NULL OR location_id = ANY($3)) ORDER BY order_date DESC NULLS LAST LIMIT 100", [workspaceId, id, context.scope]),
        pool.query("SELECT id, rating, title, status, created_at FROM business_reviews WHERE workspace_id = $1 AND customer_id = $2 AND ($3::bigint[] IS NULL OR location_id = ANY($3)) ORDER BY created_at DESC LIMIT 100", [workspaceId, id, context.scope]),
        pool.query(
          `SELECT i.id, i.status, i.created_at
           FROM review_invitations i
           JOIN business_customers c ON c.workspace_id = i.workspace_id
             AND c.workspace_id = $1 AND c.id = $2
             AND ((c.email IS NOT NULL AND lower(i.email) = lower(c.email))
               OR (c.phone IS NOT NULL AND regexp_replace(i.phone, '\\D', '', 'g') = regexp_replace(c.phone, '\\D', '', 'g')))
           WHERE i.workspace_id = $1 AND $3::bigint[] IS NULL
           ORDER BY i.created_at DESC LIMIT 100`,
          [workspaceId, id, context.scope],
        ),
        pool.query("SELECT id, interaction_type, summary, author_user_id, created_at FROM business_customer_interactions WHERE workspace_id = $1 AND customer_id = $2 AND ($3::bigint[] IS NULL OR location_id = ANY($3)) ORDER BY created_at DESC LIMIT 100", [workspaceId, id, context.scope]),
      ]);
      sendJson(response, 200, { customer: result.rows[0], orders: orders.rows, reviews: reviews.rows, invitations: invitations.rows, interactions: interactions.rows });
      return;
    }
    sendJson(response, 200, { customer: result.rows[0] });
    return;
  }
  const table = {
    locations: "business_locations_phase4", products: "business_products",
    services: "business_services", orders: "business_orders",
  }[resource];
  if (!table) return sendJson(response, 400, { error: "Unsupported record type." });
  if (resource === "locations" && scope && !scope.includes(String(id))) {
    return sendJson(response, 404, { error: "Location not found." });
  }
  if (resource === "orders" && scope && !scope.length) {
    return sendJson(response, 404, { error: "Order not found." });
  }
  const result = await pool.query(
    `SELECT * FROM ${table} WHERE workspace_id = $1 AND id = $2
       ${resource === "orders" ? "AND ($3::bigint[] IS NULL OR location_id = ANY($3))" : ""}`,
    resource === "orders" ? [workspaceId, id, scope] : [workspaceId, id],
  );
  if (!result.rowCount) return sendJson(response, 404, { error: "Record not found." });
  if ((resource === "products" || resource === "services") && scope) {
    const joinTable = resource === "products" ? "product_locations" : "service_locations";
    const foreign = resource === "products" ? "product_id" : "service_id";
    const allowed = await pool.query(
      `SELECT 1 FROM ${joinTable} WHERE workspace_id = $1 AND ${foreign} = $2 AND location_id = ANY($3::bigint[]) LIMIT 1`,
      [workspaceId, id, scope],
    );
    if (!allowed.rowCount) return sendJson(response, 404, { error: "Record not found." });
  }
  if (resource === "orders") {
    const items = await pool.query("SELECT * FROM order_items WHERE workspace_id = $1 AND order_id = $2 ORDER BY id", [workspaceId, id]);
    sendJson(response, 200, { order: result.rows[0], items: items.rows });
  } else {
    sendJson(response, 200, { [resource.slice(0, -1)]: result.rows[0] });
  }
}

async function createCatalogRecord(response, context) {
  const { pool, workspaceId, userId, resource, body, scope, writeAudit, assertEntitlement } = context;
  if (resource === "locations") {
    if (assertEntitlement) await assertEntitlement(pool, workspaceId, "locations", 1);
    const name = text(body.name, 160, "Location name", { required: true });
    if (name.length < 2) throw Object.assign(new Error("Location name must be at least 2 characters."), { status: 400 });
    const address = object(body.address, "Address");
    const phone = normalizePhone(body.phone);
    const email = normalizeEmail(body.email);
    const hours = object(body.operatingHours, "Operating hours");
    const created = await pool.query(
      `INSERT INTO business_locations_phase4 (workspace_id, name, address, phone, email, operating_hours, timezone)
       VALUES ($1, $2, $3::jsonb, NULLIF($4, ''), NULLIF($5, ''), $6::jsonb, $7)
       RETURNING *`,
      [workspaceId, name, JSON.stringify(address), phone, email, JSON.stringify(hours), text(body.timezone || "UTC", 80, "Timezone", { required: true })],
    );
    await writeAudit(pool, { workspaceId, actorUserId: userId, action: "location.create", resource: "business_location", resourceId: created.rows[0].id });
    sendJson(response, 201, { location: created.rows[0] });
    return;
  }
  if (resource === "products") {
    if (assertEntitlement) await assertEntitlement(pool, workspaceId, "products", 1);
    const values = productValues(body);
    if (scope && !values.locationIds.length) {
      throw Object.assign(new Error("Assign this product to at least one of your permitted locations."), { status: 400 });
    }
    const created = await withTransaction(pool, async (client) => {
      const insert = await client.query(
        `INSERT INTO business_products
          (workspace_id, name, description, brand, category, images, sku, model, indicative_price,
           currency, availability, public_slug, status, external_id)
         VALUES ($1,$2,NULLIF($3,''),NULLIF($4,''),NULLIF($5,''),$6::jsonb,NULLIF($7,''),NULLIF($8,''),
           $9,$10,$11,$12,$13,NULLIF($14,''))
         RETURNING *`,
        [workspaceId, values.name, values.description, values.brand, values.category, JSON.stringify(values.images),
          values.sku, values.model, values.indicativePrice, values.currency, values.availability,
          `${slug(values.name)}-${crypto.randomBytes(3).toString("hex")}`, values.status, values.externalId],
      );
      await validateLocations(client, workspaceId, values.locationIds, scope);
      await replaceAssociations(client, workspaceId, insert.rows[0].id, values.locationIds, "product_locations", "product_id");
      await saveVariants(client, insert.rows[0].id, values.variants);
      return insert.rows[0];
    });
    await writeAudit(pool, { workspaceId, actorUserId: userId, action: "product.create", resource: "business_product", resourceId: created.id });
    sendJson(response, 201, { product: created });
    return;
  }
  if (resource === "services") {
    if (assertEntitlement) await assertEntitlement(pool, workspaceId, "services", 1);
    const values = serviceValues(body);
    if (scope && !values.locationIds.length) {
      throw Object.assign(new Error("Assign this service to at least one of your permitted locations."), { status: 400 });
    }
    const created = await withTransaction(pool, async (client) => {
      await validateLocations(client, workspaceId, values.locationIds, scope);
      const insert = await client.query(
        `INSERT INTO business_services
          (workspace_id, name, description, category, indicative_price, currency, public_slug, external_id, status, location_id)
         VALUES ($1,$2,NULLIF($3,''),NULLIF($4,''),$5,$6,$7,NULLIF($8,''),$9,$10)
         RETURNING *`,
        [workspaceId, values.name, values.description, values.category, values.indicativePrice,
          values.currency, `${slug(values.name)}-${crypto.randomBytes(3).toString("hex")}`,
          values.externalId, values.status, values.locationIds[0] || null],
      );
      await replaceAssociations(client, workspaceId, insert.rows[0].id, values.locationIds, "service_locations", "service_id");
      return insert.rows[0];
    });
    await writeAudit(pool, { workspaceId, actorUserId: userId, action: "service.create", resource: "business_service", resourceId: created.id });
    sendJson(response, 201, { service: created });
    return;
  }
  if (resource === "customers") {
    const customer = await saveCustomer(pool, workspaceId, body, "manual", scope);
    await writeAudit(pool, { workspaceId, actorUserId: userId, action: "customer.create_or_merge", resource: "business_customer", resourceId: customer.id });
    sendJson(response, customer.created ? 201 : 200, { customer: publicCustomer(customer), created: customer.created, merged: !customer.created });
    return;
  }
  if (resource === "orders") {
    const order = await createOrder(pool, workspaceId, body, "manual", scope);
    await writeAudit(pool, { workspaceId, actorUserId: userId, action: "order.create", resource: "business_order", resourceId: order.id });
    sendJson(response, 201, { order });
    return;
  }
  sendJson(response, 405, { error: "Use the dedicated endpoint to create this resource." });
}

function productValues(body) {
  const name = text(body.name, 160, "Product name", { required: true });
  if (name.length < 2) throw Object.assign(new Error("Product name must be at least 2 characters."), { status: 400 });
  const images = stringArray(body.images, "Product images", 10);
  if (images.some((url) => {
    try { return new URL(url).protocol !== "https:"; } catch { return true; }
  })) throw Object.assign(new Error("Product images must be HTTPS URLs. Uploads require configured private image storage."), { status: 400 });
  const availability = body.availability || "unknown";
  const status = body.status || "active";
  if (!AVAILABILITY.has(availability) || !["draft", "active", "archived"].includes(status)) {
    throw Object.assign(new Error("Product status or availability is invalid."), { status: 400 });
  }
  const currency = text(body.currency || "USD", 3, "Currency", { required: true }).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw Object.assign(new Error("Currency must be a three-letter code."), { status: 400 });
  const variants = body.variants === undefined ? undefined : body.variants;
  return {
    name, description: text(body.description, 10000, "Description"),
    brand: text(body.brand, 160, "Brand"), category: text(body.category, 120, "Category"),
    images, sku: text(body.sku, 120, "SKU"), model: text(body.model, 160, "Model"),
    indicativePrice: numeric(body.indicativePrice, "Indicative price", { nullable: true }),
    currency,
    availability, status, externalId: text(body.externalId, 200, "External product ID"),
    locationIds: stringArray(body.locationIds, "Product locations").map(String),
    variants,
  };
}

function serviceValues(body) {
  const name = text(body.name, 160, "Service name", { required: true });
  if (name.length < 2) throw Object.assign(new Error("Service name must be at least 2 characters."), { status: 400 });
  const status = body.status || "active";
  if (!["draft", "active", "archived"].includes(status)) {
    throw Object.assign(new Error("Service status is invalid."), { status: 400 });
  }
  const currency = text(body.currency || "USD", 3, "Currency", { required: true }).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw Object.assign(new Error("Currency must be a three-letter code."), { status: 400 });
  return {
    name, description: text(body.description, 10000, "Description"),
    category: text(body.category, 120, "Category"),
    indicativePrice: numeric(body.indicativePrice, "Indicative price", { nullable: true }),
    currency,
    externalId: text(body.externalId, 200, "External service ID"),
    locationIds: stringArray(body.locationIds, "Service locations").map(String),
    status,
  };
}

async function updateCatalogRecord(response, context) {
  const { pool, workspaceId, userId, resource, body, id, scope, writeAudit, requireWorkspacePermission } = context;
  if (resource === "customers") {
    const existing = await pool.query("SELECT id FROM business_customers WHERE workspace_id = $1 AND id = $2", [workspaceId, id]);
    if (!existing.rowCount) return sendJson(response, 404, { error: "Customer not found." });
    const name = body.name === undefined ? null : text(body.name, 160, "Customer name");
    const email = body.email === undefined ? null : normalizeEmail(body.email) || null;
    const phone = body.phone === undefined ? null : normalizePhone(body.phone) || null;
    const consentStatus = body.consentStatus === undefined ? null : body.consentStatus;
    if (consentStatus && !CONSENT_STATUSES.has(consentStatus)) {
      return sendJson(response, 400, { error: "Consent status must be unknown, opted_in, or opted_out." });
    }
    const updated = await pool.query(
      `UPDATE business_customers SET
        name = COALESCE($3, name), email = CASE WHEN $4::boolean THEN $5 ELSE email END,
        phone = CASE WHEN $6::boolean THEN $7 ELSE phone END,
        consent_status = COALESCE($8, consent_status),
        consent = CASE WHEN $9::jsonb IS NULL THEN consent ELSE $9::jsonb END,
        updated_at = now()
       WHERE workspace_id = $1 AND id = $2 AND erased_at IS NULL
       RETURNING id, name, consent_status, created_at, updated_at`,
      [workspaceId, id, name, email !== null || body.email !== undefined, email,
        phone !== null || body.phone !== undefined, phone, consentStatus,
        body.consent === undefined ? null : JSON.stringify(object(body.consent, "Consent"))],
    );
    if (!updated.rowCount) return sendJson(response, 409, { error: "Erased customer details cannot be restored." });
    await writeAudit(pool, { workspaceId, actorUserId: userId, action: "customer.update", resource: "business_customer", resourceId: id });
    sendJson(response, 200, { customer: updated.rows[0] });
    return;
  }
  if (resource === "locations") {
    if (!["owner", "admin"].includes(context.workspace.role)) {
      return sendJson(response, 403, { error: "Only workspace owners and admins can manage locations." });
    }
    const name = body.name === undefined ? null : text(body.name, 160, "Location name", { required: true });
    const address = body.address === undefined ? null : JSON.stringify(object(body.address, "Address"));
    const phone = body.phone === undefined ? null : normalizePhone(body.phone);
    const email = body.email === undefined ? null : normalizeEmail(body.email);
    const hours = body.operatingHours === undefined ? null : JSON.stringify(object(body.operatingHours, "Operating hours"));
    const status = body.status === undefined ? null : body.status;
    if (status && !LOCATION_STATUSES.has(status)) return sendJson(response, 400, { error: "Location status is invalid." });
    if (body.memberUserIds !== undefined &&
        !await requireWorkspacePermission(pool, userId, workspaceId, "locations.members.manage")) {
      return sendJson(response, 403, { error: "Only workspace owners and admins can manage location access." });
    }
    const productIds = body.productIds === undefined ? null : stringArray(body.productIds, "Location products").map(String);
    const serviceIds = body.serviceIds === undefined ? null : stringArray(body.serviceIds, "Location services").map(String);
    const users = body.memberUserIds === undefined ? null : stringArray(body.memberUserIds, "Location members").map(String);
    const updated = await withTransaction(pool, async (client) => {
      await validateLocationId(client, workspaceId, id, scope);
      if (productIds) await validateIds(client, "business_products", workspaceId, productIds);
      if (serviceIds) await validateIds(client, "business_services", workspaceId, serviceIds);
      if (users) {
        const members = await client.query(
          "SELECT user_id FROM workspace_memberships WHERE workspace_id = $1 AND user_id = ANY($2::text[]) AND status = 'active'",
          [workspaceId, users],
        );
        if (members.rowCount !== users.length) {
          throw Object.assign(new Error("Every assigned user must be an active workspace member."), { status: 400 });
        }
      }
      const location = await client.query(
        `UPDATE business_locations_phase4 SET name = COALESCE($3, name),
          address = COALESCE($4::jsonb, address), phone = CASE WHEN $5::boolean THEN NULLIF($6, '') ELSE phone END,
          email = CASE WHEN $7::boolean THEN NULLIF($8, '') ELSE email END,
          operating_hours = COALESCE($9::jsonb, operating_hours), timezone = COALESCE($10, timezone),
          status = COALESCE($11, status), updated_at = now()
         WHERE workspace_id = $1 AND id = $2 RETURNING *`,
        [workspaceId, id, name, address, body.phone !== undefined, phone, body.email !== undefined, email,
          hours, body.timezone === undefined ? null : text(body.timezone, 80, "Timezone", { required: true }), status],
      );
      if (!location.rowCount) return null;
      if (productIds) await replaceLocationAssociations(client, workspaceId, id, productIds, "product_locations", "product_id");
      if (serviceIds) await replaceLocationAssociations(client, workspaceId, id, serviceIds, "service_locations", "service_id");
      if (users) {
        await client.query("DELETE FROM workspace_location_memberships WHERE workspace_id = $1 AND location_id = $2", [workspaceId, id]);
        for (const memberId of users) {
          await client.query(
            "INSERT INTO workspace_location_memberships (workspace_id, location_id, user_id, assigned_by) VALUES ($1, $2, $3, $4)",
            [workspaceId, id, memberId, userId],
          );
        }
      }
      return location.rows[0];
    });
    if (!updated) return sendJson(response, 404, { error: "Location not found." });
    await writeAudit(pool, { workspaceId, actorUserId: userId, action: "location.update", resource: "business_location", resourceId: id });
    sendJson(response, 200, { location: updated });
    return;
  }
  if (resource === "products") {
    const values = productValues(body);
    if (scope && !values.locationIds.length) {
      throw Object.assign(new Error("Assign this product to at least one of your permitted locations."), { status: 400 });
    }
    const updated = await withTransaction(pool, async (client) => {
      await validateLocations(client, workspaceId, values.locationIds, scope);
      const result = await client.query(
        `UPDATE business_products SET name=$3, description=NULLIF($4,''), brand=NULLIF($5,''),
          category=NULLIF($6,''), images=$7::jsonb, sku=NULLIF($8,''), model=NULLIF($9,''),
          indicative_price=$10, currency=$11, availability=$12, status=$13, external_id=NULLIF($14,''),
          updated_at=now()
         WHERE workspace_id=$1 AND id=$2 RETURNING *`,
        [workspaceId, id, values.name, values.description, values.brand, values.category,
          JSON.stringify(values.images), values.sku, values.model, values.indicativePrice, values.currency,
          values.availability, values.status, values.externalId],
      );
      if (!result.rowCount) return null;
      if (scope) {
        await replaceScopedAssociations(client, workspaceId, id, values.locationIds, "product_locations", "product_id", scope);
      } else {
        await replaceAssociations(client, workspaceId, id, values.locationIds, "product_locations", "product_id");
      }
      await saveVariants(client, id, values.variants);
      return result.rows[0];
    });
    if (!updated) return sendJson(response, 404, { error: "Product not found." });
    await writeAudit(pool, { workspaceId, actorUserId: userId, action: "product.update", resource: "business_product", resourceId: id });
    sendJson(response, 200, { product: updated });
    return;
  }
  if (resource === "services") {
    const values = serviceValues(body);
    if (scope && !values.locationIds.length) {
      throw Object.assign(new Error("Assign this service to at least one of your permitted locations."), { status: 400 });
    }
    const updated = await withTransaction(pool, async (client) => {
      await validateLocations(client, workspaceId, values.locationIds, scope);
      const result = await client.query(
        `UPDATE business_services SET name=$3, description=NULLIF($4,''), category=NULLIF($5,''),
          indicative_price=$6, currency=$7, status=$8, external_id=NULLIF($9,''),
          location_id=CASE WHEN $11::boolean THEN $10 ELSE location_id END, updated_at=now()
         WHERE workspace_id=$1 AND id=$2 RETURNING *`,
        [workspaceId, id, values.name, values.description, values.category, values.indicativePrice,
          values.currency, values.status, values.externalId, values.locationIds[0] || null, scope === null],
      );
      if (!result.rowCount) return null;
      if (scope) {
        await replaceScopedAssociations(client, workspaceId, id, values.locationIds, "service_locations", "service_id", scope);
      } else {
        await replaceAssociations(client, workspaceId, id, values.locationIds, "service_locations", "service_id");
      }
      return result.rows[0];
    });
    if (!updated) return sendJson(response, 404, { error: "Service not found." });
    await writeAudit(pool, { workspaceId, actorUserId: userId, action: "service.update", resource: "business_service", resourceId: id });
    sendJson(response, 200, { service: updated });
    return;
  }
  if (resource === "orders") {
    const status = body.status;
    if (status !== undefined && !ORDER_STATUSES.has(status)) return sendJson(response, 400, { error: "Order status is invalid." });
    const fulfilledAt = body.fulfilledAt === undefined ? null : dateValue(body.fulfilledAt, "Completion date");
    const updated = await pool.query(
      `UPDATE business_orders SET status = COALESCE($3, status),
        fulfilled_at = CASE WHEN $4::boolean THEN $5::timestamptz ELSE fulfilled_at END,
        updated_at = now()
       WHERE workspace_id = $1 AND id = $2 AND ($6::bigint[] IS NULL OR location_id = ANY($6))
       RETURNING *`,
      [workspaceId, id, status || null, body.fulfilledAt !== undefined, fulfilledAt, scope],
    );
    if (!updated.rowCount) return sendJson(response, 404, { error: "Order not found." });
    await writeAudit(pool, { workspaceId, actorUserId: userId, action: "order.update", resource: "business_order", resourceId: id });
    sendJson(response, 200, { order: updated.rows[0] });
    return;
  }
  sendJson(response, 405, { error: "This record cannot be edited." });
}

async function archiveCatalogRecord(response, context) {
  const { pool, workspaceId, userId, resource, id, writeAudit, requireWorkspacePermission } = context;
  if (resource === "products" || resource === "services") {
    const table = resource === "products" ? "business_products" : "business_services";
    const updated = await pool.query(
      `UPDATE ${table} SET status = 'archived', updated_at = now()
       WHERE workspace_id = $1 AND id = $2 AND status <> 'archived' RETURNING id`,
      [workspaceId, id],
    );
    if (!updated.rowCount) return sendJson(response, 404, { error: "Active catalog record not found." });
    await writeAudit(pool, { workspaceId, actorUserId: userId, action: `${resource.slice(0, -1)}.archive`, resource: resource === "products" ? "business_product" : "business_service", resourceId: id });
    sendJson(response, 200, { archived: true });
    return;
  }
  if (resource === "locations") {
    const updated = await pool.query(
      "UPDATE business_locations_phase4 SET status = 'inactive', updated_at = now() WHERE workspace_id = $1 AND id = $2 AND status = 'active' RETURNING id",
      [workspaceId, id],
    );
    if (!updated.rowCount) return sendJson(response, 404, { error: "Active location not found." });
    await writeAudit(pool, { workspaceId, actorUserId: userId, action: "location.archive", resource: "business_location", resourceId: id });
    sendJson(response, 200, { archived: true });
    return;
  }
  if (resource === "customers") {
    if (!await requireWorkspacePermission(pool, userId, workspaceId, "records.delete")) {
      return sendJson(response, 403, { error: "You do not have permission to erase customer information." });
    }
    const updated = await pool.query(
      `UPDATE business_customers SET name='Erased customer', email=NULL, phone=NULL, consent='{}'::jsonb,
        consent_status='unknown', erased_at=now(), updated_at=now()
       WHERE workspace_id=$1 AND id=$2 AND erased_at IS NULL RETURNING id`,
      [workspaceId, id],
    );
    if (!updated.rowCount) return sendJson(response, 404, { error: "Customer not found or already erased." });
    await writeAudit(pool, { workspaceId, actorUserId: userId, action: "customer.erase_pii", resource: "business_customer", resourceId: id });
    sendJson(response, 200, { erased: true });
    return;
  }
  if (resource === "review-links") {
    const revoked = await pool.query(
      "UPDATE review_collection_links SET status='revoked' WHERE workspace_id=$1 AND id=$2 AND status='active' RETURNING id",
      [workspaceId, id],
    );
    if (!revoked.rowCount) return sendJson(response, 404, { error: "Active review link not found." });
    await writeAudit(pool, { workspaceId, actorUserId: userId, action: "review_link.revoke", resource: "review_collection_link", resourceId: id });
    sendJson(response, 200, { revoked: true });
    return;
  }
  sendJson(response, 405, { error: "This record cannot be deleted." });
}

async function validateLocationId(pool, workspaceId, id, scope) {
  if (scope && !scope.includes(String(id))) {
    throw Object.assign(new Error("You do not have access to this location."), { status: 403 });
  }
  const result = await pool.query("SELECT 1 FROM business_locations_phase4 WHERE workspace_id=$1 AND id=$2", [workspaceId, id]);
  if (!result.rowCount) throw Object.assign(new Error("Location not found."), { status: 404 });
}

async function customerIsInScope(pool, workspaceId, customerId, scope) {
  if (scope === null) {
    const result = await pool.query(
      "SELECT 1 FROM business_customers WHERE workspace_id=$1 AND id=$2",
      [workspaceId, customerId],
    );
    return result.rowCount > 0;
  }
  if (!scope.length) return false;
  const result = await pool.query(
    `SELECT 1 FROM business_customers c
     WHERE c.workspace_id=$1 AND c.id=$2 AND (
       EXISTS (SELECT 1 FROM business_orders o WHERE o.workspace_id=c.workspace_id AND o.customer_id=c.id
         AND o.location_id=ANY($3::bigint[]))
       OR EXISTS (SELECT 1 FROM business_reviews r WHERE r.workspace_id=c.workspace_id AND r.customer_id=c.id
         AND r.location_id=ANY($3::bigint[]))
       OR EXISTS (SELECT 1 FROM business_customer_interactions i WHERE i.workspace_id=c.workspace_id AND i.customer_id=c.id
         AND i.location_id=ANY($3::bigint[]))
       OR (NOT EXISTS (SELECT 1 FROM business_orders o WHERE o.workspace_id=c.workspace_id AND o.customer_id=c.id)
         AND NOT EXISTS (SELECT 1 FROM business_reviews r WHERE r.workspace_id=c.workspace_id AND r.customer_id=c.id)
         AND NOT EXISTS (SELECT 1 FROM business_customer_interactions i WHERE i.workspace_id=c.workspace_id AND i.customer_id=c.id))
     )`,
    [workspaceId, customerId, scope],
  );
  return result.rowCount > 0;
}

async function validateIds(pool, table, workspaceId, ids) {
  if (!ids.length) return;
  const result = await pool.query(`SELECT id FROM ${table} WHERE workspace_id=$1 AND id=ANY($2::bigint[])`, [workspaceId, ids]);
  if (result.rowCount !== ids.length) throw Object.assign(new Error("A selected item is not in this workspace."), { status: 400 });
}

async function saveCustomer(pool, workspaceId, body, source, scope = null) {
  const name = text(body.name, 160, "Customer name");
  const email = normalizeEmail(body.email);
  const phone = normalizePhone(body.phone);
  if (!email && !phone) throw Object.assign(new Error("Provide an email address or phone number."), { status: 400 });
  const consentStatus = body.consentStatus || "unknown";
  if (!CONSENT_STATUSES.has(consentStatus)) throw Object.assign(new Error("Consent status is invalid."), { status: 400 });
  const consent = object(body.consent, "Consent");
  let existing = await pool.query(
    `SELECT id FROM business_customers WHERE workspace_id=$1 AND erased_at IS NULL
       AND (($2 <> '' AND lower(email)=lower($2))
         OR ($3 <> '' AND regexp_replace(phone, '\\D', '', 'g')=regexp_replace($3, '\\D', '', 'g')))
     ORDER BY id LIMIT 2`,
    [workspaceId, email, phone],
  );
  if (existing.rowCount > 1) {
    throw Object.assign(new Error("Email and phone match different customer records. Resolve the duplicate records before continuing."), { status: 409 });
  }
  if (existing.rowCount && scope && !(await customerIsInScope(pool, workspaceId, existing.rows[0].id, scope))) {
    throw Object.assign(new Error("Customer not found in your assigned locations."), { status: 404 });
  }
  let customer;
  let created = true;
  if (existing.rowCount) {
    created = false;
    const updated = await pool.query(
      `UPDATE business_customers SET name=COALESCE(NULLIF($3,''),name),
         email=COALESCE(NULLIF($4,''),email), phone=COALESCE(NULLIF($5,''),phone),
         consent_status=$6, consent=consent || $7::jsonb, source=$8, updated_at=now()
       WHERE workspace_id=$1 AND id=$2 AND erased_at IS NULL
       RETURNING id,name,email,phone,consent,consent_status,source,created_at,updated_at`,
      [workspaceId, existing.rows[0].id, name, email, phone, consentStatus, JSON.stringify(consent), source],
    );
    customer = updated.rows[0];
  } else {
    const inserted = await pool.query(
      `INSERT INTO business_customers (workspace_id,name,email,phone,consent,consent_status,source)
       VALUES ($1,NULLIF($2,''),NULLIF($3,''),NULLIF($4,''),$5::jsonb,$6,$7)
       RETURNING id,name,email,phone,consent,consent_status,source,created_at,updated_at`,
      [workspaceId, name, email, phone, JSON.stringify(consent), consentStatus, source],
    );
    customer = inserted.rows[0];
  }
  return { ...customer, created };
}

function publicCustomer(customer) {
  return {
    id: customer.id, name: customer.name, email: maskEmail(customer.email),
    phone: maskPhone(customer.phone), consentStatus: customer.consent_status,
    source: customer.source, createdAt: customer.created_at, updatedAt: customer.updated_at,
  };
}

async function createOrder(pool, workspaceId, body, source, scope) {
  const reference = text(body.externalReference, 160, "Order reference", { required: true });
  const status = body.status || "pending";
  if (!ORDER_STATUSES.has(status)) throw Object.assign(new Error("Order status is invalid."), { status: 400 });
  const orderDate = dateValue(body.orderDate, "Purchase date");
  const fulfilledAt = dateValue(body.fulfilledAt, "Completion date");
  const customerId = body.customerId ? String(body.customerId) : null;
  const locationId = body.locationId ? String(body.locationId) : null;
  if (scope && !locationId) {
    throw Object.assign(new Error("Orders created by location-scoped members must include an assigned location."), { status: 400 });
  }
  const items = body.items;
  if (!Array.isArray(items) || items.length === 0 || items.length > 100) {
    throw Object.assign(new Error("Add at least one product or service to the order."), { status: 400 });
  }
  const create = async (client) => {
    if (customerId) {
      const customer = await client.query("SELECT id FROM business_customers WHERE workspace_id=$1 AND id=$2", [workspaceId, customerId]);
      if (!customer.rowCount) throw Object.assign(new Error("Customer does not belong to this workspace."), { status: 400 });
      if (scope && !(await customerIsInScope(client, workspaceId, customerId, scope))) {
        throw Object.assign(new Error("Customer is not available in your assigned locations."), { status: 404 });
      }
    }
    if (locationId) await validateLocationId(client, workspaceId, locationId, scope);
    const currency = text(body.currency || "USD", 3, "Currency", { required: true }).toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) throw Object.assign(new Error("Currency must be a three-letter code."), { status: 400 });
    const created = await client.query(
      `INSERT INTO business_orders (workspace_id,customer_id,external_reference,status,metadata,order_date,
          fulfilled_at,location_id,source,currency,external_id)
       VALUES ($1,$2,$3,$4,'{}'::jsonb,$5,$6,$7,$8,$9,NULLIF($10,''))
       RETURNING *`,
      [workspaceId, customerId, reference, status, orderDate, fulfilledAt, locationId,
        source, currency, text(body.externalId, 200, "External order ID")],
    );
    for (const item of items) {
      const productId = item.productId ? String(item.productId) : null;
      const serviceId = item.serviceId ? String(item.serviceId) : null;
      if (Boolean(productId) === Boolean(serviceId)) {
        throw Object.assign(new Error("Each order line must reference exactly one product or service."), { status: 400 });
      }
      const quantity = numeric(item.quantity ?? 1, "Quantity", { max: 1000000 });
      if (quantity <= 0) throw Object.assign(new Error("Quantity must be greater than zero."), { status: 400 });
      const unitPrice = numeric(item.unitPrice ?? 0, "Unit price", { max: 9999999999 });
      let itemName;
      let sku = "";
      if (productId) {
        const product = await client.query(
          "SELECT name, sku FROM business_products WHERE workspace_id=$1 AND id=$2 AND status <> 'archived'",
          [workspaceId, productId],
        );
        if (!product.rowCount) throw Object.assign(new Error("An order product is unavailable in this workspace."), { status: 400 });
        itemName = product.rows[0].name;
        sku = product.rows[0].sku || "";
      } else {
        const service = await client.query(
          "SELECT name FROM business_services WHERE workspace_id=$1 AND id=$2 AND status <> 'archived'",
          [workspaceId, serviceId],
        );
        if (!service.rowCount) throw Object.assign(new Error("An order service is unavailable in this workspace."), { status: 400 });
        itemName = service.rows[0].name;
      }
      await client.query(
        `INSERT INTO order_items (workspace_id,order_id,product_id,service_id,item_name,sku,quantity,unit_price)
         VALUES ($1,$2,$3,$4,$5,NULLIF($6,''),$7,$8)`,
        [workspaceId, created.rows[0].id, productId, serviceId, itemName, sku, quantity, unitPrice],
      );
    }
    return created.rows[0];
  };
  return typeof pool.connect === "function" ? withTransaction(pool, create) : create(pool);
}

async function importCsv(request, response, context) {
  const { pool, workspaceId, userId, resource, scope, writeAudit, logger } = context;
  if (!request.headers["content-type"]?.startsWith("text/csv")) {
    return sendJson(response, 415, { error: "Upload CSV as text/csv." });
  }
  const rows = parseCsv(await readText(request));
  const result = await withTransaction(pool, async (client) => {
    let imported = 0;
    if (resource === "products") {
      for (const row of rows) {
        let variants = [];
        try {
          variants = row.variants ? JSON.parse(row.variants) : [];
        } catch {
          throw Object.assign(new Error("Product variants must be a JSON array in the variants column."), { status: 400 });
        }
        const values = productValues({
          name: row.name, description: row.description, brand: row.brand, category: row.category,
          images: row.images ? row.images.split("|") : [], sku: row.sku, model: row.model,
          indicativePrice: row.indicative_price, currency: row.currency, availability: row.availability,
          status: row.status || "active", externalId: row.external_id,
          locationIds: row.location_ids ? row.location_ids.split("|").map((id) => id.trim()).filter(Boolean) : [],
          variants,
        });
        await validateLocations(client, workspaceId, values.locationIds, scope);
        const inserted = await client.query(
          `INSERT INTO business_products
            (workspace_id,name,description,brand,category,images,sku,model,indicative_price,currency,availability,public_slug,status,external_id)
           VALUES ($1,$2,NULLIF($3,''),NULLIF($4,''),NULLIF($5,''),$6::jsonb,NULLIF($7,''),NULLIF($8,''),$9,$10,$11,$12,$13,NULLIF($14,''))
           RETURNING id`,
          [workspaceId, values.name, values.description, values.brand, values.category, JSON.stringify(values.images),
            values.sku, values.model, values.indicativePrice, values.currency, values.availability,
            `${slug(values.name)}-${crypto.randomBytes(3).toString("hex")}`, values.status, values.externalId],
        );
        await replaceAssociations(client, workspaceId, inserted.rows[0].id, values.locationIds,
          "product_locations", "product_id");
        await saveVariants(client, inserted.rows[0].id, values.variants);
        imported += 1;
      }
    } else if (resource === "customers") {
      for (const row of rows) {
        await saveCustomer(client, workspaceId, {
          name: row.name, email: row.email, phone: row.phone,
          consentStatus: row.consent_status || "unknown",
        }, "csv_import", scope);
        imported += 1;
      }
    } else {
      const grouped = new Map();
      for (const row of rows) {
        const reference = text(row.order_reference, 160, "Order reference", { required: true });
        let group = grouped.get(reference);
        if (!group) {
          group = {
            externalReference: reference, status: row.status || "pending",
            orderDate: row.order_date || null, fulfilledAt: row.fulfilled_at || null,
            currency: row.currency || "USD", externalId: row.external_id || "",
            items: [],
          };
          if (row.customer_email || row.customer_phone) {
            const customer = await saveCustomer(client, workspaceId, {
              name: row.customer_name, email: row.customer_email, phone: row.customer_phone,
            }, "csv_import", scope);
            group.customerId = customer.id;
          }
          if (row.location_name) {
            const location = await client.query(
              "SELECT id FROM business_locations_phase4 WHERE workspace_id=$1 AND lower(name)=lower($2) AND status='active'",
              [workspaceId, row.location_name],
            );
            if (!location.rowCount) throw Object.assign(new Error(`Location "${row.location_name}" was not found.`), { status: 400 });
            group.locationId = location.rows[0].id;
          }
          grouped.set(reference, group);
        }
        if (row.product_sku) {
          const product = await client.query(
            "SELECT id,name,sku,indicative_price FROM business_products WHERE workspace_id=$1 AND lower(sku)=lower($2) AND status <> 'archived'",
            [workspaceId, row.product_sku],
          );
          if (!product.rowCount) throw Object.assign(new Error(`Product SKU "${row.product_sku}" was not found.`), { status: 400 });
          group.items.push({
            productId: product.rows[0].id, name: product.rows[0].name, sku: product.rows[0].sku,
            quantity: row.quantity || 1, unitPrice: row.unit_price || product.rows[0].indicative_price || 0,
          });
        } else if (row.service_name) {
          const service = await client.query(
            "SELECT id,name,indicative_price FROM business_services WHERE workspace_id=$1 AND lower(name)=lower($2) AND status <> 'archived'",
            [workspaceId, row.service_name],
          );
          if (!service.rowCount) throw Object.assign(new Error(`Service "${row.service_name}" was not found.`), { status: 400 });
          group.items.push({
            serviceId: service.rows[0].id, name: service.rows[0].name,
            quantity: row.quantity || 1, unitPrice: row.unit_price || service.rows[0].indicative_price || 0,
          });
        } else {
          throw Object.assign(new Error("Each order import row needs a product_sku or service_name."), { status: 400 });
        }
      }
      for (const order of grouped.values()) {
        await createOrder(client, workspaceId, order, "csv_import", context.scope);
        imported += 1;
      }
    }
    return { imported };
  });
  await writeAudit(pool, {
    workspaceId, actorUserId: userId, action: `${resource}.csv_import`,
    resource: resource === "products" ? "business_product" : resource === "orders" ? "business_order" : "business_customer",
    metadata: { rowCount: rows.length, imported: result.imported },
  });
  sendJson(response, 200, { imported: result.imported, rows: rows.length });
}

async function customerInteractionsRequest(request, response, context) {
  const { pool, workspaceId, userId, customerId, writeAudit, scope } = context;
  if (!(await customerIsInScope(pool, workspaceId, customerId, scope))) {
    return sendJson(response, 404, { error: "Customer not found." });
  }
  if (request.method === "GET") {
    const history = await pool.query(
      `SELECT id, interaction_type, summary, author_user_id, created_at
       FROM business_customer_interactions WHERE workspace_id=$1 AND customer_id=$2
         AND ($3::bigint[] IS NULL OR location_id=ANY($3))
       ORDER BY created_at DESC LIMIT 100`,
      [workspaceId, customerId, scope],
    );
    sendJson(response, 200, { interactions: history.rows });
    return;
  }
  if (request.method !== "POST") return sendJson(response, 405, { error: "Method not allowed." });
  const body = await readJson(request);
  const type = body.type || "note";
  if (!["note", "call", "email", "meeting", "other"].includes(type)) {
    return sendJson(response, 400, { error: "Interaction type is invalid." });
  }
  const summary = text(body.summary, 5000, "Interaction summary", { required: true });
  const locationId = body.locationId ? String(body.locationId) : null;
  if (scope && !locationId) return sendJson(response, 400, { error: "Choose an assigned location for this customer interaction." });
  if (locationId) await validateLocationId(pool, workspaceId, locationId, scope);
  const created = await pool.query(
    `INSERT INTO business_customer_interactions
      (workspace_id,customer_id,author_user_id,interaction_type,summary,location_id)
     SELECT $1,$2,$3,$4,$5,$6 WHERE EXISTS (
       SELECT 1 FROM business_customers WHERE workspace_id=$1 AND id=$2 AND erased_at IS NULL
     ) RETURNING id, interaction_type, summary, author_user_id, created_at`,
    [workspaceId, customerId, userId, type, summary, locationId],
  );
  if (!created.rowCount) return sendJson(response, 404, { error: "Active customer not found." });
  await writeAudit(pool, { workspaceId, actorUserId: userId, action: "customer.interaction.create", resource: "business_customer", resourceId: customerId });
  sendJson(response, 201, { interaction: created.rows[0] });
}

async function orderInvitationRequest(request, response, context) {
  const { pool, workspaceId, userId, orderId, scope, writeAudit } = context;
  if (request.method !== "POST") return sendJson(response, 405, { error: "Method not allowed." });
  const order = await pool.query(
    `SELECT o.id,o.status,o.location_id,c.name,c.email,c.phone,c.erased_at
     FROM business_orders o
     LEFT JOIN business_customers c ON c.workspace_id=o.workspace_id AND c.id=o.customer_id
     WHERE o.workspace_id=$1 AND o.id=$2
       AND ($3::bigint[] IS NULL OR o.location_id=ANY($3))`,
    [workspaceId, orderId, scope],
  );
  if (!order.rowCount) return sendJson(response, 404, { error: "Order not found." });
  if (!["confirmed", "fulfilled"].includes(order.rows[0].status)) {
    return sendJson(response, 409, { error: "Review invitations are only available for confirmed or fulfilled orders." });
  }
  if (order.rows[0].erased_at || (!order.rows[0].email && !order.rows[0].phone)) {
    return sendJson(response, 409, { error: "The linked customer has no usable contact details." });
  }
  const duplicate = await pool.query(
    `SELECT id,status FROM review_invitations WHERE workspace_id=$1 AND order_id=$2
       AND status NOT IN ('failed','opted_out') ORDER BY created_at DESC LIMIT 1`,
    [workspaceId, orderId],
  );
  if (duplicate.rowCount) {
    return sendJson(response, 409, { error: `An invitation already exists for this order (${duplicate.rows[0].status}).` });
  }
  const created = await pool.query(
    `INSERT INTO review_invitations
      (workspace_id,order_id,customer_name,email,phone,status)
     VALUES ($1,$2,NULLIF($3,''),NULLIF($4,''),NULLIF($5,''),'draft')
     RETURNING id,status,created_at`,
    [workspaceId, orderId, order.rows[0].name, order.rows[0].email, order.rows[0].phone],
  );
  await writeAudit(pool, {
    workspaceId, actorUserId: userId, action: "order.review_invitation.create",
    resource: "business_order", resourceId: orderId,
    metadata: { invitationId: created.rows[0].id },
  });
  sendJson(response, 201, {
    invitation: { id: created.rows[0].id, status: created.rows[0].status, created_at: created.rows[0].created_at },
    delivery: "draft",
    message: "Invitation draft saved. Email/SMS delivery credentials are not configured.",
  });
}

async function reviewLinksRequest(request, response, context) {
  const { pool, workspaceId, userId, scope, id, query, writeAudit } = context;
  if (request.method === "GET") {
    const result = await pool.query(
      `SELECT link.id, link.label, link.status, link.created_at,
              l.name AS location_name, p.name AS product_name, s.name AS service_name
       FROM review_collection_links link
       LEFT JOIN business_locations_phase4 l ON l.workspace_id=link.workspace_id AND l.id=link.location_id
       LEFT JOIN business_products p ON p.workspace_id=link.workspace_id AND p.id=link.product_id
       LEFT JOIN business_services s ON s.workspace_id=link.workspace_id AND s.id=link.service_id
       WHERE link.workspace_id=$1 AND ($2::bigint[] IS NULL OR link.location_id=ANY($2))
         AND ($3::bigint IS NULL OR link.location_id=$3)
       ORDER BY link.created_at DESC LIMIT 100`,
      [workspaceId, scope, query.get("locationId") || null],
    );
    sendJson(response, 200, { links: result.rows });
    return;
  }
  if (request.method === "DELETE" && id) {
    const revoked = await pool.query(
      "UPDATE review_collection_links SET status='revoked' WHERE workspace_id=$1 AND id=$2 AND status='active' RETURNING id",
      [workspaceId, id],
    );
    if (!revoked.rowCount) return sendJson(response, 404, { error: "Active review link not found." });
    await writeAudit(pool, { workspaceId, actorUserId: userId, action: "review_link.revoke", resource: "review_collection_link", resourceId: id });
    sendJson(response, 200, { revoked: true });
    return;
  }
  if (request.method !== "POST") return sendJson(response, 405, { error: "Method not allowed." });
  const body = await readJson(request);
  const locationId = body.locationId ? String(body.locationId) : null;
  const productId = body.productId ? String(body.productId) : null;
  const serviceId = body.serviceId ? String(body.serviceId) : null;
  if (productId && serviceId) return sendJson(response, 400, { error: "A link can refer to a product or a service, not both." });
  if (scope && !locationId) return sendJson(response, 400, { error: "Location-scoped members must create a location-specific review link." });
  if (locationId) await validateLocationId(pool, workspaceId, locationId, scope);
  if (productId) await validateIds(pool, "business_products", workspaceId, [productId]);
  if (serviceId) await validateIds(pool, "business_services", workspaceId, [serviceId]);
  if (locationId && productId) {
    const association = await pool.query(
      "SELECT 1 FROM product_locations WHERE workspace_id=$1 AND product_id=$2 AND location_id=$3",
      [workspaceId, productId, locationId],
    );
    if (!association.rowCount) return sendJson(response, 400, { error: "Associate this product with the selected location before creating its review link." });
  }
  if (locationId && serviceId) {
    const association = await pool.query(
      "SELECT 1 FROM service_locations WHERE workspace_id=$1 AND service_id=$2 AND location_id=$3",
      [workspaceId, serviceId, locationId],
    );
    if (!association.rowCount) return sendJson(response, 400, { error: "Associate this service with the selected location before creating its review link." });
  }
  const label = text(body.label || "Review collection link", 160, "Link label", { required: true });
  const token = crypto.randomBytes(24).toString("base64url");
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const created = await pool.query(
    `INSERT INTO review_collection_links
      (workspace_id,location_id,product_id,service_id,label,token_hash,created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id,label,status,created_at`,
    [workspaceId, locationId, productId, serviceId, label, tokenHash, userId],
  );
  await writeAudit(pool, { workspaceId, actorUserId: userId, action: "review_link.create", resource: "review_collection_link", resourceId: created.rows[0].id });
  sendJson(response, 201, { link: created.rows[0], url: `/screens/write_a_review.html?token=${encodeURIComponent(token)}` });
}

async function verificationRequest(request, response, context) {
  const { pool, workspaceId, userId, workspace, reviewId, writeAudit, requireWorkspacePermission, scope } = context;
  if (!reviewId) return sendJson(response, 400, { error: "Review ID is required." });
  if (request.method === "GET") {
    const verification = await pool.query(
      `SELECT id,status,verification_method,reviewed_by,reviewed_at,created_at,updated_at
       FROM purchase_verifications WHERE workspace_id=$1 AND business_review_id=$2
       ORDER BY updated_at DESC LIMIT 1`,
      [workspaceId, reviewId],
    );
    if (!verification.rowCount) return sendJson(response, 200, { verification: null, history: [] });
    const history = await pool.query(
      `SELECT event_type,detail,created_at FROM purchase_verification_history
       WHERE workspace_id=$1 AND verification_id=$2 ORDER BY created_at`,
      [workspaceId, verification.rows[0].id],
    );
    sendJson(response, 200, { verification: verification.rows[0], history: history.rows });
    return;
  }
  if (request.method !== "PATCH") return sendJson(response, 405, { error: "Method not allowed." });
  if (!await requireWorkspacePermission(pool, userId, workspaceId, "purchase_verification.review")) {
    return sendJson(response, 403, { error: "Only workspace owners and admins may request verification review." });
  }
  const body = await readJson(request);
  if (body.status !== "manual_review") {
    return sendJson(response, 403, { error: "Businesses cannot assign purchase verification outcomes. Valid order matches are confirmed automatically; unmatched requests may only be sent for manual review." });
  }
  const review = await pool.query(
  "SELECT id,location_id FROM business_reviews WHERE workspace_id=$1 AND id=$2",
  [workspaceId, reviewId],
  );
  if (!review.rowCount) return sendJson(response, 404, { error: "Review not found." });
  if (scope && !scope.includes(String(review.rows[0].location_id))) {
  return sendJson(response, 404, { error: "Review not found." });
  }
  const reason = text(body.reason, 1000, "Review decision reason", { required: true });
  const result = await withTransaction(pool, async (client) => {
    const existing = await client.query(
      "SELECT id FROM purchase_verifications WHERE workspace_id=$1 AND business_review_id=$2 ORDER BY id DESC LIMIT 1 FOR UPDATE",
      [workspaceId, reviewId],
    );
    if (existing.rowCount) {
      const current = await client.query(
        "SELECT status,verification_method FROM purchase_verifications WHERE workspace_id=$1 AND id=$2",
        [workspaceId, existing.rows[0].id],
      );
      if (current.rows[0]?.status === "verified") {
        throw Object.assign(new Error("A merchant-confirmed order match cannot be changed through manual review."), { status: 409 });
      }
    }
    const verification = existing.rowCount
      ? await client.query(
        `UPDATE purchase_verifications SET status=$3,verification_method='manual_review',
            reviewed_by=$4,reviewed_at=now(),updated_at=now()
         WHERE workspace_id=$1 AND id=$2 RETURNING *`,
        [workspaceId, existing.rows[0].id, body.status, userId],
      )
      : await client.query(
        `INSERT INTO purchase_verifications
          (workspace_id,business_review_id,status,verification_method,reviewed_by,reviewed_at)
         VALUES ($1,$2,$3,'manual_review',$4,now()) RETURNING *`,
        [workspaceId, reviewId, body.status, userId],
      );
    await client.query(
      `INSERT INTO purchase_verification_history (workspace_id,verification_id,actor_user_id,event_type,detail)
       VALUES ($1,$2,$3,$4,$5)`,
      [workspaceId, verification.rows[0].id, userId, body.status, reason],
    );
    return verification.rows[0];
  });
  await writeAudit(pool, {
    workspaceId, actorUserId: userId, action: `purchase_verification.${body.status}`,
    resource: "purchase_verification", resourceId: result.id, metadata: { reviewId },
  });
  sendJson(response, 200, { verification: result });
}

async function upsertCustomerFromSubmission(pool, workspaceId, name, email, phone) {
  if (!email && !phone) return null;
  try {
    const customer = await saveCustomer(pool, workspaceId, { name, email, phone }, "review_submission");
    return customer.id;
  } catch (error) {
    if (error.code === "23505") {
      const customer = await saveCustomer(pool, workspaceId, { name, email, phone }, "review_submission");
      return customer.id;
    }
    throw error;
  }
}

module.exports = {
  handleCatalogRequest,
  normalizeEmail,
  normalizePhone,
  parseCsv,
  upsertCustomerFromSubmission,
};
