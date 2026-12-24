"use strict";

const crypto = require("node:crypto");

function slugify(value) {
  const slug = String(value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
  return slug || "business";
}

function initialsFor(name) {
  return String(name || "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0] || "")
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function domainForWebsite(website) {
  const value = typeof website === "string" ? website.trim() : "";
  if (!value) return "";
  try {
    const url = new URL(value.includes("://") ? value : `https://${value}`);
    return ["http:", "https:"].includes(url.protocol) ? url.hostname.toLowerCase() : "";
  } catch {
    return "";
  }
}

async function syncPublicBusinessListing(client, workspaceId, profile) {
  const workspaceResult = await client.query(
    "SELECT id, slug FROM business_workspaces WHERE id = $1 FOR UPDATE",
    [workspaceId],
  );
  const workspace = workspaceResult.rows[0];
  if (!workspace) throw Object.assign(new Error("The business workspace no longer exists."), { status: 404 });

  const name = String(profile.business_name || "").trim();
  const address = profile.address && typeof profile.address === "object" && !Array.isArray(profile.address)
    ? profile.address
    : {};
  const listing = {
    name,
    domain: domainForWebsite(profile.website),
    category: String(profile.category || "").trim().slice(0, 160),
    location: String(address.street || "").trim().slice(0, 500),
    city: String(address.city || "").trim().slice(0, 160),
    mark: String(profile.brand_mark || "").trim().toUpperCase().slice(0, 3) || initialsFor(name),
    description: String(profile.description || "").trim().slice(0, 5000),
  };

  const existing = await client.query(
    `SELECT id, slug, listing_status
     FROM public.companies
     WHERE workspace_id = $1 AND is_sample = false
     ORDER BY created_at, id
     LIMIT 1
     FOR UPDATE`,
    [workspaceId],
  );
  if (existing.rowCount) {
    const updated = await client.query(
      `UPDATE public.companies
       SET name = $2, domain = $3, category = $4, location = $5, city = $6,
           mark = $7, description = $8, claimed = true, updated_at = now()
       WHERE id = $1
       RETURNING slug, listing_status AS status`,
      [
        existing.rows[0].id,
        listing.name,
        listing.domain,
        listing.category,
        listing.location,
        listing.city,
        listing.mark,
        listing.description,
      ],
    );
    return updated.rows[0];
  }

  const baseSlug = slugify(workspace.slug || name);
  const candidates = [
    baseSlug,
    `${baseSlug}-${workspace.id}`,
    `${baseSlug}-${workspace.id}-${crypto.randomBytes(4).toString("hex")}`,
  ];
  for (const slug of candidates) {
    const created = await client.query(
      `INSERT INTO public.companies
         (name, slug, domain, category, location, city, claimed, verified, mark,
          description, is_sample, workspace_id, listing_status)
       VALUES ($1, $2, $3, $4, $5, $6, true, false, $7, $8, false, $9, 'published')
       ON CONFLICT (slug) DO NOTHING
       RETURNING slug, listing_status AS status`,
      [
        listing.name,
        slug,
        listing.domain,
        listing.category,
        listing.location,
        listing.city,
        listing.mark,
        listing.description,
        workspaceId,
      ],
    );
    if (created.rowCount) return created.rows[0];
  }

  throw Object.assign(new Error("A public profile URL could not be reserved. Try saving again."), { status: 409 });
}

module.exports = {
  domainForWebsite,
  initialsFor,
  syncPublicBusinessListing,
};
