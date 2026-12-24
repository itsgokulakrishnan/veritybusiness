# Verity Business Portal

The portal recreates the supplied Stitch project as 29 standalone, responsive screens, plus utility screens for password reset and public review submission. Each Stitch screen keeps its original layout; navigation links connect the screens locally.

## Run locally

```sh
npm run dev
```

Open `http://localhost:4174`. The dashboard is the entry screen.

## Neon Postgres

The local server uses the pooled `DATABASE_URL` from the ignored `.env.local` file. Apply schema migrations with the direct `DATABASE_URL_UNPOOLED` connection:

```sh
npm run db:migrate
npm run build
```

`GET /api/health` checks the database connection. The Help & Support form writes validated requests to `business_support_requests`.

## Implementation status

Phase 1 — Business architecture, authentication, onboarding and dashboard foundation:

- [implemented] Business sign-in, sign-up, password reset and Neon Auth session proxy
- [implemented] Dashboard, business switcher UI, onboarding, claim and verification screens
- [implemented] Workspace records and tenant-scoped portal records
- [implemented] Normalized workspace, membership, claim, verification and onboarding tables
- [implemented] Workspace and onboarding APIs with server-side session and membership checks
- [pending approval] Production-ready RBAC, invitations and workspace provisioning workflows

The master specification remains phase-gated. Phase 1 is complete to the point supported by the existing project; review and approve it before starting later phases.

Phase 2 — Review management, responses, customer issues and public profile management:

- [implemented] Review inbox, detail, public profile and customer issue screens
- [implemented] Normalized review-response history and customer-issue event tables
- [implemented] Workspace-scoped review response and customer issue APIs
- [implemented] Business profile saves publish or refresh the workspace's public Verity directory listing
- [implemented] Public profile and question APIs resolve published directory slugs
- [implemented] Profile tabs load the active workspace, edit business details, manage profile locations and verification, and configure a public initials mark
- [not available] Custom image logo uploads
- [pending approval] Disputes/appeals, response templates and assignment workflows

Phase 3 — Review collection, campaigns, templates, QR codes and automations:

- [implemented] QR-code review links and public review submission flow
- [implemented] Collection, invitation, campaign and automation screens
- [implemented] Normalized campaign, invitation, message-template and automation tables
- [implemented] Workspace-scoped collection APIs
- [external configuration] Email/SMS/WhatsApp delivery, provider webhooks and delivery execution

Phase 4 — Products, services, locations, orders and purchase verification:

- [implemented] Normalized location, product, variant, service, customer, order and verification tables
- [implemented] Workspace-scoped catalog and order APIs
- [pending] Dedicated catalog/order UI routes and purchase evidence workflows

Phase 06 — Analytics, customer intelligence, reports and AI assistance (**deferred**):

- [deferred] Existing analytics/report code remains partial; no Phase 06 work is included in the Phase 08 widget implementation.
- [deferred] Competitor data and AI integrations remain unconfigured.

Phase 07 — Shopify, WooCommerce, custom website integrations and communications (**deferred**):

- [deferred] No Shopify, WooCommerce, custom-store synchronization, or integration marketplace work is included in Phase 08.

Phase 08 — Website widgets:

- [implemented in source] Workspace-scoped widget builder, published-data API, script embed, domain/token verification, event tracking and installation management.
- [rollout pending] Apply `023_phase08_website_widgets.sql` to the production database and configure `WIDGET_SIGNING_SECRET` (32+ characters) and canonical HTTPS `PUBLIC_APP_URL`.
- [limitation] Secure review-submission attribution, iframe-only embedding and a separate CDN are not implemented.

Phase 09 — Subscriptions and billing:

- [implemented in source] Configurable plans, monthly/annual cycles, entitlements, usage tracking, plan changes, cancellation/reactivation, billing profiles and invoice/transaction records
- [prepared] Razorpay checkout and signed webhook architecture; no paid state is activated without a verified provider event
- [external configuration] `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, optional test mode and Razorpay plan IDs
- [rollout pending] Apply `024_phase09_billing_subscriptions.sql`; configure tax rules and complete GST/invoice legal review
- [deferred] Advanced analytics, AI and store integrations remain disabled

Phase 10 — Integration testing and production readiness:

- [audited] Security review, migration preview, origin validation and billing reactivation/usage fixes
- [known limitation] Authenticated two-workspace browser testing, live provider webhooks and private evidence uploads are incomplete
- [report] `PRODUCTION_READINESS_REPORT.md` records launch blockers and external configuration
- [external configuration] Production secrets, payment and communication providers, CDN/embed signing and monitoring
- [legal review] Indian DPDP and consumer communication requirements require professional legal review

## Phase 08 widget setup

Set `WIDGET_SIGNING_SECRET` as a server-only environment variable with at least 32 characters and `PUBLIC_APP_URL` to the dashboard's canonical HTTPS origin (for this deployment, `https://veritybusiness.vercel.app`). The server uses this canonical origin when set, or the trusted reverse-proxy `X-Forwarded-Proto` plus request host when it is not. Do not put the signing secret in browser code. Publish a widget, register the exact website domain, and add the one-time script snippet generated by the builder. Installation verification occurs on the first successful load from that domain.

The Phase 08 migration was verified on a temporary Neon branch, which was discarded. It has not been applied to the production branch. Review and apply the migration through the deployment process before deploying this source version. See [BUSINESS_DASHBOARD_PROGRESS.md](./BUSINESS_DASHBOARD_PROGRESS.md) for verified scope, test results and limitations.

## Screens

Each screen is available at `/screens/<screen-name>.html`. The complete set is under [`public/screens/`](public/screens/), and the source visual system is in [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md).

Neon Auth powers email/password accounts, while workspace records, support tickets, generated QR links, and customer-submitted reviews are stored in Postgres. QR links open `/write-a-review?token=...`; submissions are attached to the owning business workspace. Email/SMS invitations and payment processing still need external provider configuration.
