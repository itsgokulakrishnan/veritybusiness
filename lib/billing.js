const crypto = require("node:crypto");

const BILLING_FEATURES = Object.freeze({
  monthly_review_invitations: "Monthly review invitations",
  locations: "Business locations",
  team_members: "Team members",
  products: "Products",
  services: "Services",
  widgets: "Website widgets",
  campaigns: "Review campaigns",
  automations: "Automation workflows",
  report_exports: "Report exports",
  advanced_analytics: "Advanced analytics",
  integrations: "Third-party integrations",
});

function billingError(message, status = 403) {
  return Object.assign(new Error(message), { status });
}

function normalizeCycle(value) {
  return value === "annual" ? "annual" : "monthly";
}

function billingPeriod(subscription, now = new Date()) {
  const start = subscription?.usage_period_start
    ? new Date(subscription.usage_period_start)
    : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = subscription?.usage_period_end
    ? new Date(subscription.usage_period_end)
    : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  if (Number.isNaN(start.valueOf()) || Number.isNaN(end.valueOf()) || end <= start) {
    const fallbackStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const fallbackEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    return { start: fallbackStart, end: fallbackEnd };
  }
  return { start, end };
}

function entitlementValue(plan, featureKey) {
  const value = plan?.entitlements?.[featureKey];
  if (typeof value === "boolean") return value;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && /^-?\d+$/.test(value)) return Number(value);
  return featureKey === "advanced_analytics" || featureKey === "integrations" ? false : -1;
}

function assertSubscriptionAvailable(subscription, now = new Date()) {
  if (subscription.status === "cancelled" || subscription.status === "expired" || subscription.status === "inactive") {
    throw billingError("This workspace has no active paid or free subscription.", 402);
  }
  if (subscription.status === "trialing" && subscription.trial_ends_at &&
      new Date(subscription.trial_ends_at) <= now) {
    throw billingError("The subscription trial has ended. Select a plan to continue.", 402);
  }
  if (subscription.is_complimentary &&
      (!subscription.complimentary_until || new Date(subscription.complimentary_until) <= now)) {
    throw billingError("The complimentary subscription period has ended.", 402);
  }
  if (subscription.status === "past_due" &&
      (!subscription.grace_ends_at || new Date(subscription.grace_ends_at) < now)) {
    throw billingError("The payment grace period has ended. Resolve billing to continue.", 402);
  }
  if (subscription.cancel_at_period_end) {
    const effectiveAt = subscription.cancellation_effective_at || subscription.current_period_end;
    if (effectiveAt && new Date(effectiveAt) <= now) {
      throw billingError("The subscription has ended. Select a plan to continue.", 402);
    }
  }
}

async function ensureSubscription(pool, workspaceId) {
  let result = await pool.query(
    `SELECT ws.*, sp.name AS plan_name, sp.description AS plan_description,
            sp.currency AS plan_currency, sp.monthly_amount_minor,
            sp.annual_amount_minor, sp.trial_days, sp.entitlements,
            sp.provider_plan_refs, scheduled.code AS scheduled_plan_code
     FROM workspace_subscriptions ws
     JOIN subscription_plans sp ON sp.id = ws.plan_id
     LEFT JOIN subscription_plans scheduled ON scheduled.id = ws.scheduled_plan_id
     WHERE ws.workspace_id = $1
     LIMIT 1`,
    [workspaceId],
  );
  if (result.rowCount) {
    let subscription = result.rows[0];
    if (subscription.scheduled_plan_code === "free" &&
        subscription.scheduled_effective_at &&
        new Date(subscription.scheduled_effective_at) <= new Date()) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const scheduled = await client.query(
          `SELECT ws.scheduled_plan_id, ws.scheduled_billing_cycle, ws.scheduled_effective_at,
                  ws.status, ws.cancel_at_period_end, ws.updated_by, plan.code AS plan_code
           FROM workspace_subscriptions ws
           JOIN subscription_plans plan ON plan.id = ws.scheduled_plan_id
           WHERE ws.workspace_id = $1
           FOR UPDATE OF ws`,
          [workspaceId],
        );
        if (scheduled.rowCount && scheduled.rows[0].plan_code === "free" &&
            scheduled.rows[0].scheduled_effective_at &&
            new Date(scheduled.rows[0].scheduled_effective_at) <= new Date() &&
            scheduled.rows[0].status !== "cancelled" &&
            !scheduled.rows[0].cancel_at_period_end) {
          await client.query(
            `UPDATE workspace_subscriptions
             SET plan_id = $2, plan_code = 'free',
                 billing_cycle = COALESCE($3, 'monthly'),
                 status = CASE WHEN status = 'trialing' THEN 'active' ELSE status END,
                 trial_ends_at = CASE WHEN status = 'trialing' THEN NULL ELSE trial_ends_at END,
                 is_complimentary = false, complimentary_until = NULL,
                 scheduled_plan_id = NULL, scheduled_billing_cycle = NULL,
                 scheduled_effective_at = NULL, updated_at = now()
             WHERE workspace_id = $1`,
            [workspaceId, scheduled.rows[0].scheduled_plan_id, scheduled.rows[0].scheduled_billing_cycle],
          );
          await client.query(
            `INSERT INTO billing_audit_logs
               (workspace_id, actor_user_id, action, metadata)
             VALUES ($1, $2, 'subscription.scheduled_free_plan_applied', $3::jsonb)`,
            [
              workspaceId,
              scheduled.rows[0].updated_by,
              JSON.stringify({ effectiveAt: scheduled.rows[0].scheduled_effective_at }),
            ],
          );
        }
        await client.query("COMMIT");
        result = await pool.query(
          `SELECT ws.*, sp.name AS plan_name, sp.description AS plan_description,
                  sp.currency AS plan_currency, sp.monthly_amount_minor,
                  sp.annual_amount_minor, sp.trial_days, sp.entitlements,
                  sp.provider_plan_refs, scheduled.code AS scheduled_plan_code
           FROM workspace_subscriptions ws
           JOIN subscription_plans sp ON sp.id = ws.plan_id
           LEFT JOIN subscription_plans scheduled ON scheduled.id = ws.scheduled_plan_id
           WHERE ws.workspace_id = $1
           LIMIT 1`,
          [workspaceId],
        );
        subscription = result.rows[0];
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    }
    const periodEnd = subscription.usage_period_end ? new Date(subscription.usage_period_end) : null;
    const now = new Date();
    if (!subscription.usage_period_start || !periodEnd || periodEnd <= now) {
      const next = await pool.query(
        `UPDATE workspace_subscriptions
         SET usage_period_start=date_trunc('month', now()),
             usage_period_end=date_trunc('month', now()) + interval '1 month',
             updated_at=now()
         WHERE workspace_id=$1
         RETURNING *`,
        [workspaceId],
      );
      return {
        ...next.rows[0],
        plan_name: subscription.plan_name,
        plan_description: subscription.plan_description,
        plan_currency: subscription.plan_currency,
        monthly_amount_minor: subscription.monthly_amount_minor,
        annual_amount_minor: subscription.annual_amount_minor,
        trial_days: subscription.trial_days,
        entitlements: subscription.entitlements,
        provider_plan_refs: subscription.provider_plan_refs,
      };
    }
    return subscription;
  }

  const free = await pool.query(
    "SELECT id, code, name, description, currency, monthly_amount_minor, annual_amount_minor, trial_days, entitlements, provider_plan_refs FROM subscription_plans WHERE code='free' AND status='active'",
  );
  if (!free.rowCount) throw billingError("A default free plan is not configured.", 503);
  result = await pool.query(
    `INSERT INTO workspace_subscriptions
       (workspace_id, plan_id, plan_code, status, billing_cycle, usage_period_start, usage_period_end)
     VALUES ($1, $2, 'free', 'active', 'monthly', date_trunc('month', now()), date_trunc('month', now()) + interval '1 month')
     RETURNING *`,
    [workspaceId, free.rows[0].id],
  );
  return {
    ...result.rows[0],
    plan_name: free.rows[0].name,
    plan_description: free.rows[0].description,
    plan_currency: free.rows[0].currency,
    monthly_amount_minor: free.rows[0].monthly_amount_minor,
    annual_amount_minor: free.rows[0].annual_amount_minor,
    trial_days: free.rows[0].trial_days,
    entitlements: free.rows[0].entitlements,
    provider_plan_refs: free.rows[0].provider_plan_refs,
  };
}

async function getUsage(pool, workspaceId, subscription) {
  const period = billingPeriod(subscription);
  const result = await pool.query(
    `SELECT feature_key, used
     FROM subscription_usage
     WHERE workspace_id = $1 AND period_start = $2`,
    [workspaceId, period.start],
  );
  return {
    periodStart: period.start.toISOString(),
    periodEnd: period.end.toISOString(),
    usage: Object.fromEntries(result.rows.map((row) => [row.feature_key, Number(row.used)])),
  };
}

async function getResourceCount(pool, workspaceId, featureKey) {
  const queries = {
    locations: "SELECT count(*)::int AS count FROM business_locations_phase4 WHERE workspace_id=$1 AND status='active'",
    team_members: "SELECT count(*)::int AS count FROM workspace_memberships WHERE workspace_id=$1 AND status='active'",
    products: "SELECT count(*)::int AS count FROM business_products WHERE workspace_id=$1 AND status='active'",
    services: "SELECT count(*)::int AS count FROM business_services WHERE workspace_id=$1 AND status='active'",
    widgets: "SELECT count(*)::int AS count FROM business_widgets WHERE workspace_id=$1 AND status='published'",
    campaigns: "SELECT count(*)::int AS count FROM review_campaigns WHERE workspace_id=$1 AND status NOT IN ('archived','cancelled')",
    automations: "SELECT count(*)::int AS count FROM review_automations WHERE workspace_id=$1 AND status='active'",
  };
  if (!queries[featureKey]) return null;
  const result = await pool.query(queries[featureKey], [workspaceId]);
  return Number(result.rows[0].count);
}

async function assertEntitlement(pool, workspaceId, featureKey, quantity = 1, options = {}) {
  if (!BILLING_FEATURES[featureKey]) throw billingError("Unsupported subscription feature.");
  const subscription = await ensureSubscription(pool, workspaceId);
  assertSubscriptionAvailable(subscription);
  const limit = entitlementValue(
    { entitlements: subscription.entitlements || {} },
    featureKey,
  );
  if (typeof limit === "boolean") {
    if (!limit) throw billingError(`${BILLING_FEATURES[featureKey]} is not included in the current plan.`, 402);
  } else if (limit !== -1) {
    const periodUsage = await getUsage(pool, workspaceId, subscription);
    if (featureKey === "monthly_review_invitations" || featureKey === "report_exports") {
      const used = periodUsage.usage[featureKey] || 0;
      if (used + quantity > limit) {
        throw billingError(
          `${BILLING_FEATURES[featureKey]} limit reached (${used} of ${limit}). Upgrade or wait until ${periodUsage.periodEnd}.`,
          402,
        );
      }
    } else {
      const current = options.currentCount !== undefined
        ? Number(options.currentCount)
        : await getResourceCount(pool, workspaceId, featureKey);
      if (current !== null && current + quantity > limit) {
        throw billingError(
          `${BILLING_FEATURES[featureKey]} limit reached (${current} of ${limit}). Upgrade or remove existing records before adding more.`,
          402,
        );
      }
    }
  }
  return subscription;
}

async function recordUsage(pool, {
  workspaceId,
  featureKey,
  quantity = 1,
  idempotencyKey,
  resourceType = "",
  resourceId = "",
  actorUserId = "",
}) {
  if (!BILLING_FEATURES[featureKey]) throw billingError("Unsupported subscription feature.");
  if (!idempotencyKey) throw billingError("A usage idempotency key is required.");
  const subscription = await ensureSubscription(pool, workspaceId);
  const period = billingPeriod(subscription);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const lockedSubscription = await client.query(
      `SELECT ws.status, ws.grace_ends_at, ws.trial_ends_at, ws.is_complimentary,
              ws.complimentary_until, ws.cancel_at_period_end, ws.cancellation_effective_at,
              ws.current_period_end, sp.entitlements
       FROM workspace_subscriptions ws
       JOIN subscription_plans sp ON sp.id = ws.plan_id
       WHERE ws.workspace_id=$1
       FOR UPDATE`,
      [workspaceId],
    );
    if (!lockedSubscription.rowCount) throw billingError("Subscription not found.", 404);
    const state = lockedSubscription.rows[0];
    assertSubscriptionAvailable(state);
    const event = await client.query(
      `INSERT INTO subscription_usage_events
         (workspace_id, feature_key, quantity, idempotency_key, resource_type, resource_id, actor_user_id)
       VALUES ($1,$2,$3,$4,NULLIF($5,''),NULLIF($6,''),NULLIF($7,''))
       ON CONFLICT (workspace_id, feature_key, idempotency_key) DO NOTHING
       RETURNING id`,
      [workspaceId, featureKey, quantity, idempotencyKey, resourceType, resourceId, actorUserId],
    );
    if (event.rowCount) {
      if (featureKey === "monthly_review_invitations" || featureKey === "report_exports") {
        const limit = entitlementValue(
          { entitlements: state.entitlements || {} },
          featureKey,
        );
        if (typeof limit === "number" && limit !== -1) {
          const usageRow = await client.query(
            `SELECT used FROM subscription_usage
             WHERE workspace_id=$1 AND period_start=$2 AND feature_key=$3
             FOR UPDATE`,
            [workspaceId, period.start, featureKey],
          );
          const used = usageRow.rowCount ? Number(usageRow.rows[0].used) : 0;
          if (used + quantity > limit) {
            throw billingError(
              `${BILLING_FEATURES[featureKey]} limit reached (${used} of ${limit}). Upgrade or wait until ${period.end.toISOString()}.`,
              402,
            );
          }
        }
      }
      await client.query(
        `INSERT INTO subscription_usage
           (workspace_id, period_start, period_end, feature_key, used)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (workspace_id, period_start, feature_key)
         DO UPDATE SET used = subscription_usage.used + EXCLUDED.used,
                       period_end = EXCLUDED.period_end,
                       updated_at = now()`,
        [workspaceId, period.start, period.end, featureKey, quantity],
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

function razorpaySignature(body, secret) {
  return crypto.createHmac("sha256", secret).update(body).digest("hex");
}

function verifyRazorpayWebhook(rawBody, signature, secret) {
  if (typeof rawBody !== "string" || typeof signature !== "string" || !secret) return false;
  const expected = Buffer.from(razorpaySignature(rawBody, secret));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function invoiceReference(workspaceId, now = new Date()) {
  const date = now.toISOString().slice(0, 10).replace(/-/g, "");
  return `VRT-${date}-${String(workspaceId).padStart(6, "0")}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

module.exports = {
  BILLING_FEATURES,
  assertEntitlement,
  assertSubscriptionAvailable,
  billingPeriod,
  ensureSubscription,
  entitlementValue,
  getUsage,
  invoiceReference,
  normalizeCycle,
  recordUsage,
  razorpaySignature,
  verifyRazorpayWebhook,
};
