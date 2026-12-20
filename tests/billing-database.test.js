const assert = require("node:assert/strict");
const test = require("node:test");
const { Pool } = require("pg");
const { assertEntitlement, ensureSubscription, recordUsage } = require("../lib/billing");

const expectedHost = "ep-sweet-rice-bebkkoz6.c-9.us-east-2.aws.neon.tech";
const expectedBranchId = "br-falling-frog-be8oqcyu";

test("database subscription entitlements enforce trial, complimentary, cancellation and usage limits", {
  skip: process.env.BILLING_INTEGRATION !== "1",
}, async () => {
  const connectionString = process.env.DATABASE_URL_UNPOOLED;
  assert.ok(connectionString, "DATABASE_URL_UNPOOLED is required");
  assert.equal(new URL(connectionString).hostname, expectedHost, "Only the authorized development endpoint may be used");
  assert.equal(new URL(connectionString).hostname.includes("-pooler"), false, "A direct database connection is required");

  const pool = new Pool({ connectionString, max: 2 });
  const suffix = `${Date.now()}-${process.pid}`;
  let workspaceId = "";
  let planId = "";
  try {
    const identity = await pool.query(
      `SELECT current_database() AS database, current_setting('neon.branch_id', true) AS branch_id`,
    );
    assert.equal(identity.rows[0].database, "neondb");
    assert.equal(identity.rows[0].branch_id, expectedBranchId);

    const plan = await pool.query(
      `INSERT INTO public.subscription_plans
         (code, name, description, status, publication_status, version, billing_cycles,
          currency, monthly_amount_minor, annual_amount_minor, trial_days, entitlements, created_by)
       VALUES ($1, 'Billing integration', 'Temporary entitlement test', 'active', 'published', 1,
               '["monthly"]'::jsonb, 'INR', 1000, 0, 0,
               '{"monthly_review_invitations":1}'::jsonb, 'billing-integration-test')
       RETURNING id`,
      [`billing-test-${suffix}`],
    );
    planId = String(plan.rows[0].id);
    const workspace = await pool.query(
      `INSERT INTO public.business_workspaces (owner_user_id, name, slug)
       VALUES ($1, $2, $3) RETURNING id`,
      [`billing-test-${suffix}`, `Billing entitlement ${suffix}`, `billing-entitlement-${suffix}`],
    );
    workspaceId = String(workspace.rows[0].id);
    await pool.query(
      `INSERT INTO public.workspace_subscriptions
         (workspace_id, plan_id, plan_code, status, billing_cycle,
          usage_period_start, usage_period_end)
       VALUES ($1, $2, $3, 'active', 'monthly',
               date_trunc('month', now()), date_trunc('month', now()) + interval '1 month')`,
      [workspaceId, planId, `billing-test-${suffix}`],
    );

    await assertEntitlement(pool, workspaceId, "monthly_review_invitations", 1);
    await recordUsage(pool, {
      workspaceId,
      featureKey: "monthly_review_invitations",
      quantity: 1,
      idempotencyKey: `integration-${suffix}-first`,
    });
    await assert.rejects(
      assertEntitlement(pool, workspaceId, "monthly_review_invitations", 1),
      (error) => error.status === 402 && /limit reached/i.test(error.message),
    );
    await assert.rejects(
      recordUsage(pool, {
        workspaceId,
        featureKey: "monthly_review_invitations",
        quantity: 1,
        idempotencyKey: `integration-${suffix}-over-limit`,
      }),
      (error) => error.status === 402 && /limit reached/i.test(error.message),
    );

    const freePlan = await pool.query(
      `SELECT id FROM public.subscription_plans
       WHERE code = 'free' AND status = 'active' AND publication_status = 'published'
       ORDER BY version DESC LIMIT 1`,
    );
    assert.ok(freePlan.rowCount, "The published free plan is required for a scheduled downgrade");
    await pool.query(
      `UPDATE public.workspace_subscriptions
       SET scheduled_plan_id = $2, scheduled_billing_cycle = 'monthly',
           scheduled_effective_at = now() - interval '1 minute',
           current_period_end = now() - interval '1 minute',
           updated_by = 'billing-scheduler-test'
       WHERE workspace_id = $1`,
      [workspaceId, freePlan.rows[0].id],
    );
    const switched = await ensureSubscription(pool, workspaceId);
    assert.equal(switched.plan_code, "free");
    assert.equal(switched.scheduled_plan_id, null);
    assert.equal(switched.is_complimentary, false);
    const schedulerAudit = await pool.query(
      `SELECT count(*)::int AS count FROM public.billing_audit_logs
       WHERE workspace_id = $1 AND action = 'subscription.scheduled_free_plan_applied'`,
      [workspaceId],
    );
    assert.equal(schedulerAudit.rows[0].count, 1);

    await pool.query(
      `UPDATE public.workspace_subscriptions
       SET status = 'trialing', trial_ends_at = now() - interval '1 minute'
       WHERE workspace_id = $1`,
      [workspaceId],
    );
    await assert.rejects(
      assertEntitlement(pool, workspaceId, "monthly_review_invitations", 1),
      (error) => error.status === 402 && /trial has ended/i.test(error.message),
    );
    await pool.query(
      `UPDATE public.workspace_subscriptions
       SET status = 'active', trial_ends_at = NULL, is_complimentary = true,
           complimentary_until = now() - interval '1 minute'
       WHERE workspace_id = $1`,
      [workspaceId],
    );
    await assert.rejects(
      assertEntitlement(pool, workspaceId, "monthly_review_invitations", 1),
      (error) => error.status === 402 && /complimentary subscription period has ended/i.test(error.message),
    );
    await pool.query(
      `UPDATE public.workspace_subscriptions
       SET is_complimentary = false, complimentary_until = NULL,
           cancel_at_period_end = true, cancellation_effective_at = now() - interval '1 minute'
       WHERE workspace_id = $1`,
      [workspaceId],
    );
    await assert.rejects(
      assertEntitlement(pool, workspaceId, "monthly_review_invitations", 1),
      (error) => error.status === 402 && /subscription has ended/i.test(error.message),
    );
  } finally {
    if (workspaceId) {
      await pool.query("DELETE FROM public.business_workspaces WHERE id = $1", [workspaceId]);
    }
    if (planId) {
      await pool.query("DELETE FROM public.subscription_plans WHERE id = $1", [planId]);
    }
    await pool.end();
  }
});
