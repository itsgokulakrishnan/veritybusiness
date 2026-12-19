# Verity Business Portal

The portal recreates the supplied Stitch project as 29 standalone, responsive screens, plus utility screens for password reset and public review submission. Each Stitch screen keeps its original layout; navigation links connect the screens locally.

## Run locally

```sh
npm run dev
```

Open `http://localhost:4173`. The dashboard is the entry screen.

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
- [pending approval] Disputes/appeals, response templates, assignment workflows and public profile publishing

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

Phase 5 — Analytics, customer intelligence, reports and AI assistance:

- [implemented] Analytics, sentiment and competitor screens
- [implemented] Explicit analytics snapshot and report tables/APIs
- [implemented] AI request audit table; provider calls remain configuration-dependent
- [safety] The application does not fabricate metrics or AI answers

Phase 6 — Shopify, WooCommerce, custom website integrations and communications:

- [implemented] Integration and webhook metadata tables/APIs
- [safety] Credentials are secret references; raw provider secrets are rejected
- [external configuration] Provider OAuth/apps, webhook signing, and synchronization workers

Phase 7 — Widget library, builder, embedding and installations:

- [implemented] Widget customisation screen and normalized widget tables/APIs
- [implemented] Installation-domain and ownership checks
- [external configuration] Signed embed tokens, CSP/CDN deployment and domain verification

Phase 8 — Team permissions, subscriptions, billing, notifications, security and support:

- [implemented] Role-backed workspace memberships and normalized governance tables/APIs
- [implemented] Consent and audit-log foundations
- [external configuration] Payment processor, tax invoicing and provider billing webhooks
- [security review] Production auth, RLS/equivalent isolation, secret storage and legal review remain required

Phase 9 — Integration testing and production readiness:

- [implemented] Focused Node test suite for build, syntax and migration completeness
- [known limitation] Database-backed auth, tenant isolation and provider integration tests require deployed Neon configuration
- [known limitation] Responsive/accessibility, load/performance and security testing require a running configured environment
- [external configuration] Production secrets, payment and communication providers, AI gateway, CDN/embed signing and monitoring
- [legal review] Indian DPDP and consumer communication requirements require professional legal review

## Screens

Each screen is available at `/screens/<screen-name>.html`. The complete set is under [`public/screens/`](public/screens/), and the source visual system is in [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md).

Neon Auth powers email/password accounts, while workspace records, support tickets, generated QR links, and customer-submitted reviews are stored in Postgres. QR links open `/write-a-review?token=...`; submissions are attached to the owning business workspace. Email/SMS invitations and payment processing still need external provider configuration.
