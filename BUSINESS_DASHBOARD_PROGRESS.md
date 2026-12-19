# VERITY Business Dashboard — Remaining Development Audit

Audit date: 2026-12-19
Repository: `/Users/gokul/Documents/VerityBusiness`

## Phase 03 review workflows — 2026-12-19

**Status: core workflows connected; authenticated end-to-end acceptance remains unverified.** Phase 03 migration 015 was applied to the configured Neon database. This update supersedes the older page assessments below for the pages listed here; the earlier audit is retained as historical context.

| Existing page / workflow | Implementation status |
|---|---|
| `all_reviews.html` — reviews and customer Q&A | Uses workspace-scoped review/question APIs for real records, response state, unread/reported filters, search, rating/category filters, sorting, pagination, CSV export, and empty/error/loading states. Businesses cannot edit review content, ratings, moderation status, or purchase verification, or delete reviews. Q&A answers can be saved as drafts, published, edited, and viewed in answer history. |
| `review_detail_response.html` — business responses | Loads the selected workspace review and its response history, templates, notes, tags, assignment, public media, Living Review updates, purchase-verification state, and dispute history. Draft/publish/edit/archive actions, reusable templates, internal notes/tags, policy reports, and eligible appeals use workspace APIs. |
| `customer_feedback_issue_tracking.html` — issue queue | Loads actual issue rows and aggregate counts; queue status filters and empty/error states use workspace issue data. |
| `issue_resolution_details.html` — issue resolution | Loads a workspace-scoped issue, linked review, assignee, status, and timeline. Status changes, escalation/reopening, business-reported resolution, assignment, and internal notes persist. Business resolution is not customer confirmation. |
| `notifications_activity.html` — notifications | Replaces demonstration notifications with actual workspace records, category filters, linked navigation, per-user read state, mark-all-read, and empty/error states. |
| `business_overview_dashboard.html` — metrics, action centre, and notification dropdown | Review totals, date-range rating/response metrics, verified/unverified counts, rating distribution, pending responses, open issues, unanswered questions, and notifications are driven by workspace APIs. Fictional initial KPI/review/action values are hidden or replaced with placeholders. Sentiment is explicitly unavailable until a supported analysis integration exists. |
| Public profile read model | Published reviews, official responses, public HTTPS media/Living Review updates, and published Q&A answers are available from `/api/public/profiles/:slug`. This is an API read model, not proof of synchronization with the separate consumer website. |

### Phase 03 validation

- Migration `015_phase03_review_management.sql` applied successfully; the migration runner reported versions 001–014 already applied and applied 015.
- `FOUNDATION_INTEGRATION=1 npm test`: 5 tests passed, including live PostgreSQL two-account workspace isolation and normalized review/response/note/dispute/notification tenant-boundary checks. Test fixtures were rolled back.
- Final `FOUNDATION_INTEGRATION=1 npm test`: 5 passed, 0 failed, 0 skipped.
- Final `npm run build`, `node --check server.js`, `node --check public/app.js`, and `git diff --check`: passed.
- Runtime smoke: `/api/health` returned HTTP 200, `/api/session` returned unauthenticated, and a protected workspace API returned HTTP 401.
- Browser smoke confirmed a protected notification page redirects to sign-in; authenticated workflow browser tests could not be run without an authenticated test account/session.
- Browser check confirmed an unauthenticated visit to a protected notification page redirects to sign-in. No authenticated browser session or test credentials were available, so review submission-to-response workflows, refresh persistence, switching, API-failure UX, and authenticated cross-tenant denial were not browser-verified.

### Remaining Phase 03 dependencies and limitations

- The separate consumer-facing website must consume the public profile API to display/synchronize published reviews, responses, and answers; that external integration is not configured or verified here.
- No secure upload/signing service is configured for private customer media or purchase evidence. The UI only displays explicitly public HTTPS media and does not expose private storage references.
- There is no admin moderation application in this phase. Businesses can submit policy reports and appeal an existing decision; they cannot create or alter moderation outcomes.
- Customer-confirmed resolution remains unavailable; only business-reported resolution is recorded.
- Email/SMS delivery and external AI/messaging APIs remain unconfigured and were not added.
- `portal_records` is retained for existing QR review-link tokens and legacy compatibility/backfill paths. Phase 03 does not delete legacy data or remove those remaining dependencies without a separately verified migration plan.

## Phase 04 catalog, customers, orders & verification — 2026-12-19

**Status: workspace APIs and existing dashboard flows are connected; authenticated browser acceptance and external synchronization remain unverified.** Phase 03 was checked first: migration 015 is recorded as applied, and the live integration suite continues to pass its review/response and two-workspace isolation checks.

| Module | Implementation status |
|---|---|
| Product management | Workspace-backed create, read, edit and archive; duplicate SKU/listing protection; search, status/category filters and pagination; variants, images, identifiers and location associations; CSV import/export; rating/count aggregation; public preview and product review links. |
| Service management | Workspace-backed create, read, edit and archive; duplicate prevention; search/status filters and pagination; indicative pricing, location associations, review aggregation, public preview and service review links. |
| Locations & branches | Existing locations page now uses normalized locations, supports search, contact details, timezone, operating hours, edit/deactivation, product/service associations, access assignments and location-specific review links. |
| Customer management | Directory, duplicate matching, consent updates, masked CSV export, CSV import, order/review/invitation history, internal interactions and PII erasure. Unmasked contact reads require `customers.pii.read` and are audited. |
| Order management | Manual and CSV order entry, line items linked to workspace products/services, customer/location associations, status updates, search/filter/sort/pagination, CSV export and order-linked review invitation drafts. |
| Purchase & experience verification | Public review submissions can match a confirmed/fulfilled order by reference and customer contact, and must also match any product/service/location-specific link. Only this match marks a review merchant-confirmed. Verification history is recorded; businesses can request manual review but cannot assign verification outcomes. Public catalog/profile reads expose the verification method. |
| Tenant integrity & permissions | APIs require workspace membership and data permissions. Location-scoped access is applied to catalog, customer, order, interaction and review-link operations. Composite workspace foreign keys protect customer/order/location/verification relationships. Important writes and private-contact reads are audited. |

### Phase 04 database changes

- Applied migrations `016_phase04_catalog_customers_orders.sql` through `019_phase04_catalog_tenant_integrity.sql` to the configured database. The additions cover catalog attributes, order items and review links, customer interactions/location access, order-linked invitations, generated public slugs and composite tenant constraints.
- No production records were reset or deleted. `portal_records` remains for legacy QR tokens and compatibility; removing it is not safe until all remaining consumers and data are migrated.

### Phase 04 validation

- `npm test`: 4 passed; the live database integration test is skipped by default.
- `FOUNDATION_INTEGRATION=1 npm test`: 5 passed, including live PostgreSQL checks for duplicate product/customer prevention, order-item and order-to-review relationships, merchant-confirmed matching, cross-workspace foreign-key rejection and Phase 03 isolation.
- `npm run db:migrate`: all migrations through 019 reported applied.
- `npm run build`, JavaScript syntax checks and `git diff --check`: passed; build validates all 33 dashboard screens and local routes.
- Browser smoke of the new protected catalog route redirected to sign-in. No authenticated test session was available, so create/edit/import/refresh, business switching, API-failure UX and authenticated cross-tenant HTTP workflows were not browser-verified. The database integration tests are not a substitute for those authenticated acceptance tests.

### Phase 04 dependencies and limitations

- Shopify, WooCommerce and custom-store synchronization are not implemented.
- The separate consumer-facing website was not changed or tested. Public profile/catalog APIs are available, but cross-site product, review and response synchronization is not established by this dashboard work.
- Secure image upload and purchase-evidence storage/signing are not configured. Product images must be public HTTPS URLs; invoices/receipts and private customer evidence cannot yet be uploaded or reviewed.
- Independent purchase verification and admin moderation decisions are not implemented. Manual review requests are recorded without fabricating a decision.
- Email/SMS invitation delivery requires provider credentials; the order flow saves a draft only.
- Authenticated browser workflows, persistence after browser refresh and location/business switching still need acceptance testing with authorized accounts.

## Phase 05 review collection & automation — 2026-12-19

**Status: collection foundations and public review links are implemented; Phase 05 is not complete.** Migration 020 is applied. The available automated suite passes, including live PostgreSQL tenant-constraint checks. No authenticated browser session was available, so authenticated page workflows and a complete invitation-to-review acceptance flow remain unverified.

| Area | Implementation status |
|---|---|
| Collection overview | Invitation/message records and workspace-scoped collection statistics are available through the collection API. Real database data replaces the previous demonstration totals. Provider readiness is reported instead of claiming unconfigured messages were sent. |
| Individual invitations | Customer/order-backed invitation drafts and unique public review links are supported. Consent, duplicate/frequency checks, token hashes and encrypted token storage are implemented. The queue only marks provider-accepted messages as sent. |
| Bulk invitations and audiences | Existing invitation screens can create invitations from selected records. CSV bulk audience ingestion and complete campaign audience dispatch are not implemented. |
| Campaigns and templates | Campaign/template records and portions of the existing UI are present, including campaign create/edit/duplicate, schedule metadata and invitation-message preview. Campaign preview-before-send, audience dispatch, complete lifecycle execution and performance/delivery acceptance are incomplete. |
| QR codes | QR records are workspace-scoped and persisted in normalized tables; public scans and links are tracked. SVG/PNG downloads, saved-code management and a print layout are present. Physical print validation and end-to-end scan-to-review conversion remain unverified. |
| Review forms | A basic form editor, normalized configurable forms and public form lookup/submission attribution are implemented. Photo/video and purchase-evidence uploads are unavailable. |
| Automation | Order/product/service completion triggers, configurable delays, follow-up scheduling, channel/template selection, execution history and duplicate protection are implemented. Manual recovery/retry controls for failed automation runs and end-to-end execution acceptance are incomplete. |
| Messaging infrastructure | Provider-independent queued jobs, automatic transient retry handling, delivery events/webhook intake, unsubscribe handling and adapters for Resend, Meta WhatsApp Cloud API and MSG91 are implemented. No provider credentials are configured; live delivery, native-provider webhook compatibility, and delivery status reconciliation have not been verified. |
| Trust and privacy | Customer consent/opt-out and invitation frequency checks are enforced server-side. Reviews are attributed to invitation, campaign, form and QR records. The public review route is accessible without dashboard login; a missing/expired link produces an explicit error. |

### Phase 05 database changes

- Applied `020_phase05_review_collection.sql` to the configured database. It adds channel consent, queued message jobs/events, configurable forms, normalized QR codes, review attribution and automation execution history, with workspace-composite relationships and tenant constraints.
- No production records were reset or deleted. Existing `portal_records` QR compatibility paths remain; this phase does not remove legacy storage.

### Phase 05 validation

- `FOUNDATION_INTEGRATION=1 npm test`: 8 passed, 0 failed, including live PostgreSQL workspace isolation and Phase 04/05 tenant relationship checks, provider-not-configured behavior, encrypted token handling and build/syntax checks.
- Browser smoke on the public review route verified it no longer redirects to dashboard login and that an invalid token displays “This review link is no longer active.” A valid invitation-to-submission flow was not browser-tested.
- `git diff --check`: passed after the final edits.
- The package exposes `build`, `test`, `db:migrate` and `dev`; no separate lint or type-check script is configured.

### Phase 05 dependencies and limitations

- Email needs `PUBLIC_APP_URL`, `INVITATION_TOKEN_ENCRYPTION_KEY`, `RESEND_API_KEY` and `RESEND_FROM_EMAIL`; WhatsApp needs the public URL/key plus `META_WHATSAPP_ACCESS_TOKEN`, `META_WHATSAPP_PHONE_NUMBER_ID` and an approved `META_WHATSAPP_TEMPLATE_NAME`; SMS needs the public URL/key plus `MSG91_AUTH_KEY`, `MSG91_FLOW_ID` and `MSG91_SENDER_ID`. These are absent in the inspected configuration, so real delivery is unavailable.
- A production-ready background worker/scheduler process and provider-specific webhook adapters/configuration must be deployed and verified. The webhook endpoint currently uses a normalized HMAC contract, not each provider's native signature contract.
- Private file storage is not configured. Photo/video and purchase-evidence uploads are unavailable.
- Full authenticated browser testing requires an authorized test account/session. Business switching, campaign audience dispatch, invitation resends, refresh persistence, API-failure UX and a valid public submission attributed back into dashboard statistics need acceptance tests with that account.
- Accordingly, Phase 05 should not be marked complete until campaign/automation gaps are implemented and the authenticated and provider-backed acceptance workflows are exercised.

## Phase 06 analytics & customer intelligence — deferred

**Status: Deferred by request.** Existing analytics/report code remains partial and is not expanded in this phase. Its previously recorded implementation and limitations below are retained for reference; they do not represent Phase 08 widget functionality.

| Page / area | Implementation status |
|---|---|
| Analytics overview | Replaced fictional KPIs and trend data with workspace API results: published-review rating and volume trends, rating distribution, verified share, response rate/time, prior-period comparisons, date and product/service/location filters, product/service/location performance, experience fingerprint, review collection funnel by channel, and separate business/customer-confirmed issue-resolution metrics. Loading and API-error states do not present demonstration values. |
| Sentiment analysis | Rating-derived sentiment (4–5 positive, 3 neutral, 1–2 negative), weekly trend, keyword-matched topics, sample coverage, small-sample suppression and supporting review links/excerpts. Latest Living Review update text is included in topic matching and evidence. The page labels these as calculated signals, not AI conclusions. |
| Recurring issue signals | Negative keyword-matched themes show current vs prior-period volume and supporting reviews. A business can create a resolution task from a linked review using the existing issue workflow; the normal issue API validates workspace membership and permissions. This is a transparent keyword signal, not semantic clustering. |
| Reports Centre | Workspace-scoped report generation/history and CSV/PDF downloads for reputation, sentiment, product, service, location, issues, collection and competitor types. Each saved report contains only the selected report type's data. CSV exports guard against spreadsheet formulas; report access uses workspace membership and `records.read`/`records.write`. |
| Competitor overview | Tracked competitor names remain workspace-backed. Fake rank, ratings and review metrics are hidden. The comparison and competitor sentiment pages now identify public metrics as unavailable instead of displaying fictional comparisons. No external public data source is connected. |
| AI business assistant | Explicitly disabled and marked not configured. No review data is sent to an AI service and no generated conclusions are presented. |

### Phase 06 database changes

- Applied `021_phase06_analytics_indexes.sql` and `022_phase06_collection_analytics_index.sql` using the migration runner's direct `DATABASE_URL_UNPOOLED` connection. The additions index filtered workspace review/issue queries and invitation date/channel rollups.
- No production records were reset, rewritten or deleted.

### Phase 06 validation

- `FOUNDATION_INTEGRATION=1 npm test`: 14 passed, 0 failed, 0 skipped. The analytics database test uses rollback-only synthetic workspace data and verifies date/status/workspace scoping, product/location filters, rejection of a foreign-workspace product filter, Living Review topic evidence, and invitation conversion by channel.
- `npm run build`: passed; 33 dashboard screens and local routes validated.
- JavaScript syntax checks and `git diff --check`: passed.
- Browser smoke of the protected analytics page redirected to the sign-in screen. No authenticated browser session was available, so interactive filters, report creation/download, refresh persistence and business switching were not browser-verified.
- Unauthenticated `GET /api/workspaces/1/intelligence/analytics` returned HTTP 401 on the isolated local server.
- No separate lint or type-check script is configured. Database integration tests exercise query syntax and calculations against the configured PostgreSQL database.

### Phase 06 dependencies and limitations

- AI summaries, assistant Q&A and generated recommendations remain disabled until a provider is selected/configured. No AI API was added.
- Competitor metrics, review comparisons and public sentiment require an authorized public data source. Only workspace competitor names can currently be tracked; there is no directory search or external data synchronization.
- Sentiment uses review ratings and a fixed keyword dictionary; it is not natural-language sentiment analysis or semantic topic clustering. Topic percentages are suppressed below five reviews, and text analysis uses the newest 5,000 matching published reviews. The latest Living Review update is considered; historical update sequences are not modeled as independent time-series entries.
- Product and service aggregates are available, but product variant comparisons are not: reviews are not linked to variant records. Customer expectation-vs-actual analysis and category-specific dimension taxonomies are also not implemented.
- Reports are generated on demand; scheduled execution, report scheduling UI and emailed delivery are not implemented. PDF output is a basic text report.
- The database integration tests verify tenant-scoped query behavior, but authenticated HTTP cross-tenant denial and end-to-end report API/browser workflows still require an authorized test account.
- Accordingly, Phase 06 should not be marked complete until the missing external integrations/advanced analyses are addressed and authenticated browser acceptance is run.

## Phase 07 commerce and store integrations — deferred

**Status: Deferred by request.** No Shopify, WooCommerce, custom-store synchronization, or integration marketplace work was performed in Phase 08. Existing integration metadata is not evidence of a live store connection. Do not configure or claim a store integration until a later phase authorizes it.

## Phase 08 website widgets — current implementation

**Status: Widget builder, published embed runtime, public data path, installation management, and tracked usage are implemented in source. Production rollout remains pending the Phase 08 migration and server configuration.**

| Page / capability | Implementation status |
|---|---|
| Reputation Tools overview | Connected to workspace widget definitions and installations. Shows real widget status and tracked 30-day usage; empty states are used when no widgets exist. Other reputation tools are explicitly not configured. |
| Website Widget Customisation | Connected to normalized widget APIs. Supports save/edit, duplicate, publish, disable, archive, actual-data preview, style/scope controls, desktop/tablet/mobile width previews, domain registration, one-time embed code, token rotation, and disable. |
| Widget library | Fourteen widget types are described. A type is enabled only when its required published reviews, media, verification, answered questions, or structured feedback exist. Customer-confirmed resolution showcase remains unavailable because public-consent data is not modeled. |
| JavaScript embed | Async `/verity-widget.js` embed uses Shadow DOM, safe `textContent` rendering, responsive layouts, cross-origin public API requests, safe HTTPS media, branding/source links, graceful error states, and multiple independent embeds on one page. Published data is fetched live with a short 30-second cache window. |
| Public widget API | Requires a workspace-bound HMAC signature, installation token hash, exact registered origin/domain, active published widget and active installation. Returns only published reviews, published responses, publicly visible HTTPS media, verified purchase indicators from recorded verification rows, published Q&A answers, or persisted numeric feedback dimensions. |
| Installation management | Domain registration, first-load verification, last-seen timestamps, token rotation, disable, and duplicate-domain protection are persisted. Raw installation tokens are only returned once in the embed code and are stored as SHA-256 hashes. |
| Widget analytics | Counts actual impressions, review interactions, profile clicks, and write-review clicks by widget and installation for a rolling 30-day view. Visitor IP addresses are not persisted; the registered referrer domain is recorded. |
| Entitlement readiness | `widget_entitlements` is present for later entitlement enforcement; no subscription restrictions are introduced in this phase. |
| Tenant/security controls | Workspace CRUD and analytics require membership plus `records.read`/`records.write`; public requests must pass signature, installation-token, status, and exact-domain checks. Database composite keys tie installations and events to the same workspace/widget. |

### Phase 08 database changes and rollout

- Added forward-only `023_phase08_website_widgets.sql`: publication/audit metadata, SHA-256 installation-token hash and verification timestamps, workspace-composite installation constraints, unique active widget/domain registration, indexed privacy-conscious usage events, and an entitlement-readiness table.
- Prepared and applied the migration on a temporary Neon branch; verified the new columns and indexes with read-only SQL, then discarded the temporary branch. **The production `production` branch was not changed.** The production migration is pending explicit approval/deployment.
- No production widget records, customer data, or review records were inserted, changed, or deleted.

### Phase 08 validation

- `npm run build`: passed (33 dashboard screens, local routes, and shared JavaScript syntax).
- `npm test`: passed (16 passed, 0 failed, 2 database integration tests skipped by default).
- Widget security/unit tests: configuration bounds, HTTPS review URLs, product/service scope requirements, domain normalization, tenant-bound HMAC signatures, token hashing, and supported type catalog passed.
- Migration verification: the temporary Neon branch accepted the migration and exposed all expected columns and indexes; temporary branch was deleted after validation.
- Browser test on a separate local sample website: two embeds loaded without duplication; the review grid displayed a recorded merchant-confirmed status and official response; HTML/script-looking review text remained text and did not execute; both installation identities verified; impression events were tracked; mobile viewport (375px) had no horizontal overflow; updated review content appeared after refresh.
- `git diff --check`: passed after final edits.
- No standalone lint or TypeScript check is configured. No authenticated dashboard session was available, so management API CRUD, workspace switching, authenticated cross-tenant denials, and database-backed page persistence were not browser-tested. The public embed browser test used an isolated synthetic fixture service, not production data.

### Phase 08 required configuration and remaining limitations

- Set `WIDGET_SIGNING_SECRET` on the server to a stable secret of at least 32 characters and set `PUBLIC_APP_URL` to the canonical HTTPS origin. Neither was present in the inspected configuration. The signing secret must never be exposed in frontend code.
- Apply migration `023_phase08_website_widgets.sql` to the production database before deploying this server/UI version. This was intentionally not applied to production during this task.
- The Write a Review widget requires the business to provide an HTTPS collection URL. It does not mint a trusted invitation/collection token or bypass the existing consumer submission flow.
- Review submission attribution is **not implemented**: public embed events cannot assert a completed review. The event schema reserves this event type for a future trusted submission callback; the dashboard labels it untracked rather than fabricating a conversion.
- The customer resolution showcase is disabled until a public customer-consent model exists. No private customer identity or purchase evidence is included in widget responses.
- Installation verification occurs on the first successful load from the exact registered domain. This is not a DNS ownership proof; owners must protect the one-time installation code and rotate it if exposed.
- No iframe-only embed, CDN deployment, origin-independent caching layer, production rate-limit service, or authenticated cross-tenant browser test was added. The endpoint uses in-process request throttling and a 30-second browser cache interval.
- Public source links point to the existing public profile data endpoint. A consumer-facing HTML profile experience and cross-repository synchronization were not added here.

## Phase 09 subscriptions & billing — current implementation

**Status: Core Phase 09 infrastructure is implemented in source. Production migration and Razorpay credentials remain deployment-dependent. Analytics, AI and third-party store integrations remain deferred.**

| Area | Implementation status |
|---|---|
| Subscription plans | Configurable normalized plans support monthly/annual cycles, minor-unit INR/future-currency prices, descriptions, trial days, entitlements and provider plan references. The migration seeds only a configurable `free` plan; no paid price is invented. Plan create/update, comparison and subscription actions are workspace/Billing APIs. |
| Entitlements | Backend checks cover monthly invitations, locations, team members, products, services, widgets, campaigns, automations and report exports. Boolean entitlements cover future advanced analytics/integrations. Direct API mutations call the entitlement service, not only the UI. |
| Usage | Billing-cycle usage events and idempotency keys are normalized. Invitation and report-export usage is counted once. Resource limits are recalculated from actual active records. Downgrades do not delete existing records; existing usage remains visible and new usage is blocked when allowed limits are exceeded. |
| Subscription lifecycle | Active/trial/past-due/cancelled states, renewal periods, cancellation-at-period-end, reactivation, scheduled plan changes and grace-period fields are modeled. Past-due work blocks billable actions after a seven-day grace period. |
| Razorpay preparation | Provider-independent payment records and a Razorpay subscription checkout call are prepared. Credentials are server-only. Checkout returns a pending provider reference and does not activate a paid plan. Native payment success is accepted only by a valid HMAC webhook. |
| Webhooks and idempotency | Razorpay `x-razorpay-signature` verification, payload SHA-256 digest, provider event idempotency, payment/refund records and processed-event audit status are implemented. Tenant association is accepted only from signed workspace notes or an existing provider subscription reference. |
| Billing profile and tax | Workspace billing name, email, phone, address, GSTIN validation and tax-exempt status persist. Invoice/payment/refund records support invoice references, tax breakdown fields and PDF download. A platform tax-rule table is included for future legal-rule configuration. |
| Fair policy | Public ratings, ranking and moderation rights are independent of subscription state. Paid plans cannot remove negative reviews or purchase verified badges. The UI and progress record identify this explicitly. |
| Deferred modules | Advanced analytics, AI and Shopify/WooCommerce/custom-store integrations remain disabled and are not activated by billing. |

### Phase 09 database changes

- Added forward-only `024_phase09_billing_subscriptions.sql` for configurable plans, entitlements, usage events, billing profiles, idempotent payment records, signed webhook events, billing audit logs and tax-rule readiness.
- The migration was prepared on an isolated Neon temporary branch and the core tables, free plan row, usage tables and webhook tables were verified. The temporary branch was discarded without production application.
- Production migration application is not performed until explicitly approved by the deployment process.

### Phase 09 required configuration

- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_WEBHOOK_SECRET`
- Optional `RAZORPAY_TEST_MODE=true|false`
- Configure provider plan IDs in each plan's `provider_plan_refs` JSON (for example `{"monthly":"plan_x","annual":"plan_y"}`). The application does not infer or invent final prices.
- Configure Razorpay's webhook to `/api/public/billing/webhooks/razorpay`.

### Phase 09 validation

- `npm run build`: passed.
- `npm test`: 19 passed, 0 failed, 2 live database tests skipped by default.
- Billing helper tests passed for cycle periods, invoice references, entitlements and HMAC-SHA256 signature validation.
- JavaScript syntax and `git diff --check`: passed.
- Neon temporary-branch migration core schema was created and verified. Temporary branch was discarded; production database remains unchanged.
- Authenticated browser subscription creation, plan changes, Razorpay live/test checkout, direct API cross-tenant limits and real payment webhook browser workflows require a configured Neon Auth test account and real Razorpay sandbox credentials.

### Phase 09 remaining limitations

- No paid price or tax rule is final; tax and invoice calculations require local tax/legal review and configuration.
- Razorpay recurring subscriptions require provider plan IDs and sandbox/live credentials.
- PDF invoices use the existing text-PDF exporter and are transaction/invoice records, not a complete Indian GST e-invoice implementation.
- Trial, grace and scheduled-change execution requires an authenticated billing worker or scheduled provider reconciliation.
- Advanced analytics, AI and store integrations remain deferred.
- The migration is prepared but not applied to production.

## Phase 10 production readiness audit — 2026-12-20

**Status: Audit complete; critical billing/security fixes were applied in source. The platform is not declared production-ready because live authenticated browser testing, external provider verification, database migration rollout and independent penetration/deployment validation remain incomplete.**

### Security fixes applied

- Restricted workspace/API mutations to an exact canonical or local application origin. Mutations without an `Origin` header are rejected rather than implicitly trusted.
- Removed locally authoritative paid-subscription reactivation. Reactivation of a provider-managed paid plan requires provider confirmation; free-plan reactivation remains local.
- Added database-row locking and atomic usage reservation for monthly invitation/report-export limits. Idempotent usage events prevent duplicate increments.
- Added authenticated-mutation and authentication-proxy rate-limit counters. Public review/question/widget limits remain in place.
- Added privacy request, retention, closure request, security-event and session-metadata schemas for future account/security workflows.
- Retained server-side tenant membership and permission checks across private APIs.

### Audit status

| Area | Status |
|---|---|
| Authentication | Partial — Neon Auth proxy/session guard exists; live registration/login/logout/reset/2FA/session revocation not browser-verified. |
| Workspace security | Partial — membership/role and selected cross-workspace isolation exist. Route-by-route and two-workspace authenticated testing remain incomplete. |
| Account settings | Partial — workspace profile/preferences, privacy requests and closure requests exist; personal profile, owner transfer UI, session revocation UI and MFA UI are incomplete. |
| Privacy protection | Partial — consent, masked PII, private evidence access boundaries and privacy request/retention/closure models exist. Actual erasure/export processing and DPDP legal review are not complete. |
| Notifications/support | Partial — normalized notifications and support submission exist; ticket history, preferences and complete lifecycle require more work. |
| Audit logs | Partial — existing audit logs cover many important writes; authentication/session and security-event metadata schemas are prepared but provider audit integration is unverified. |
| Database/API security | Partial — input checks, parameterized queries, membership checks, origin checks, idempotency and basic rate limits exist. RLS, advanced threat-model validation and live load testing are not demonstrated. |
| UI/experience | Partial — many normalized pages exist, but static sample/UrbanNest values remain on the original mock-heavy screens and several buttons/dialogs remain UI-only or provider-dependent. |
| Performance/deployment | Partial — build, syntax and migration review pass. Production environment/worker/cache/reverse-proxy/load testing is not complete. |
| External integrations | Deferred/unconfigured — Neon Auth is configured for this environment, but live auth browser acceptance and most provider/webhook credentials remain unverified. |

### Phase 10 database changes

- Added `025_phase10_privacy_account_security.sql` for privacy requests, retention policies, closure requests, security events and session metadata.
- Migrations `024` and `025` were prepared on temporary Neon branches and core tables/constraints were verified. Temporary branches were discarded; neither migration was applied to production.

### Remaining launch blockers

1. Apply and independently test migrations `023`, `024` and `025` in staging, then production.
2. Configure and verify Neon Auth production trusted origins, session cookie/security flags and test-account workflows.
3. Configure Razorpay sandbox/live credentials and provider plan IDs; verify signed webhooks and recurring lifecycle events.
4. Configure provider credentials for email/SMS/WhatsApp, or clearly keep those channels disabled.
5. Complete authenticated two-workspace browser testing for direct URL/API cross-tenant access.
6. Implement live 2FA/passkey/session revocation and account ownership transfer UI backed by the identity provider.
7. Complete secure upload/storage or clearly keep private evidence/photo/video unavailable.
8. Complete privacy export/erasure execution and legal review for Indian DPDP obligations.
9. Remove remaining static sample names/values and UI-only actions from every public/dashboard screen.
10. Verify Vercel production environment variables, TLS, worker execution, caching, backup/restore and monitoring.

## Foundation phase status — 2026-12-19

The critical architectural foundation phase is in progress/completed to the extent supportable by the configured environment. Forward-only migrations 003–012 were applied to the configured Neon database without reset or destructive operations.

### Completed foundation requirements

- [partial] Generic `portal_records` API paths now resolve an active workspace and require membership plus workspace record permissions.
- [partial] Generic create/read/update/delete is workspace-scoped rather than account-owner-only.
- [implemented] Forward migration `011_foundation_workspace_identity.sql` adds `workspace_id` and `is_demo` to portal records, an account active-workspace table, role permissions and legacy backfill.
- [implemented] Forward migration `012_foundation_backfill_unassigned_records.sql` completes legacy/unassigned record backfill and workspace active-context setup.
- [implemented] Active-workspace API and session response expose the user's workspaces/active workspace.
- [implemented] Shared page runtime sends `X-Workspace-Id` for active tenant context and workspace switching reloads in the selected business.
- [implemented] QR-code and public review QR lookup are workspace-scoped.
- [implemented] Generic portal mutations write audit-log entries.
- [implemented] Normalized workspace routes have membership checks and permission checks for read/write/governance operations.
- [implemented] Pure role matrix and live PostgreSQL two-account tenant isolation test.

### Migration details

- 011: `portal_records.workspace_id`, `portal_records.is_demo`, `account_active_workspaces`, role permissions, expanded role constraint and legacy backfill.
- 012: completes backfill for legacy records where an owner already had membership or remains unassigned.
- No database reset or destructive migration was used.
- Migration 011's initial PL/pgSQL ambiguity (`workspace_id`) was corrected to use `foundation_workspace_id`.

### Tests and results

- `npm test`: passed (4 passed, 1 skipped in the default configuration).
- `npm run build`: passed.
- Live forward migrations 003–012: applied successfully to the configured Neon database.
- Live foundation integration test with two separate synthetic accounts: passed.
- Runtime smoke: `/api/health` returned HTTP 200; `/api/session` returned `{"authenticated":false}` unauthenticated.
- Authenticated browser sign-in and live Neon Auth session/role flows were not available for complete end-to-end verification in this audit environment.

### Remaining foundation blockers

- Complete authenticated end-to-end browser tests require usable Neon Auth test accounts and session cookies.
- Legacy `portal_records` without an `owner_user_id` cannot be safely attributed and should be reviewed; no data was deleted.
- Most normalized APIs have membership/permission checks, but a complete route-by-route audit is still required.
- Consumer-facing/VERITY shared source-of-truth compatibility needs a cross-repository audit.
- Migration 011 and 012 should be reviewed on a fresh database/staging copy before production rollout.

## 1. Audit scope and method

This is a read-only gap audit against the previously supplied 853-line master specification. It inspected:

- all 31 HTML pages under `public/screens/`;
- shared routing/runtime code in `public/app.js`;
- HTTP/static/API routing and authorization code in `server.js`;
- migrations `001` through `010`;
- the Neon/Postgres configuration presence and baseline test/build;
- local route and health smoke checks.

No application code is changed by this audit.

### Validation performed

- `npm test`: 3/3 passed.
- `npm run build`: passed.
- `git diff --check`: passed.
- Local server: PostgreSQL health returned HTTP 200 `{"status":"ok","service":"postgres"}`.
- Representative pages returned HTTP 200.
- `/api/session` returned unauthenticated when called without a session.
- Local `.env.local` contains database and Neon Auth variables, but credentials and live authorization behavior were not exposed or modified.
- Browser automation and authenticated end-to-end testing were not performed.

## 2. Status legend

- **Fully implemented and functional** — complete user workflow, server enforcement and persistent data were evidenced.
- **UI implemented but functionality pending** — screen exists, but key behavior is absent, mock/static or not connected.
- **Partially implemented** — some persistence/API/UI exists, but important workflow/security requirements are missing.
- **Not implemented** — no adequate page or working backend flow exists.
- **Requires external configuration** — implementation or production operation depends on provider/environment configuration.

## 3. Executive result

No major module should currently be marked broadly “fully implemented and functional” until deployed authenticated end-to-end tests and tenant-isolation tests have been completed.

The strongest evidenced areas are:

- a 31-page responsive static portal;
- Neon Auth proxy/session guard;
- generic owner-scoped portal records;
- public review submission and QR review-link generation;
- support-ticket submission;
- normalized Phase 1–8 tables/APIs;
- health/build/test checks.

The main systemic gaps are:

1. New normalized workspaces/APIs are not the main data path used by most pages.
2. Portal records are owned only by `owner_user_id`, not a workspace/business ID. One user's multiple businesses are not reliably isolated or selectable.
3. Most dashboard pages remain static and/or use the generic JSON `portal_records` CRUD with no server-side field/schema/business workflow validation.
4. There is no evidence of authenticated Playwright/browser tests, workspace isolation tests or RBAC enforcement tests.
5. Many normalized APIs exist but are not wired to corresponding UI pages and are not covered by migration/UI route tests.
6. Provider integrations, widgets, email/SMS, payment, AI and signed embed flows are not operational.
7. The portal has no complete products/services, orders/purchase verification, Q&A, disputes/appeals, integration marketplace, dedicated billing plans, account/privacy or audit-log user workflows.

## 4. Route/page inventory and assessment

| Page | Existing UI/function | Assessment |
|---|---|---|
| `business_login.html` | Neon Auth email/password sign-in; SSO/passkey dialog | UI implemented / partial auth |
| `business_signup.html` | Sign-up and generic profile save | UI implemented / partial |
| `reset_password.html` | Neon reset-password proxy | Requires external configuration / partial |
| `find_claim_business.html` | Static claim UI | UI pending / no claim workflow |
| `initial_business_setup_checklist.html` | Checklist/static onboarding | UI pending / generic onboarding record |
| `business_ownership_verification.html` | Verification save; static methods | UI pending / partially implemented |
| `business_overview_dashboard.html` | Static KPIs/activity/workspace switcher | UI pending / data not calculated |
| `business_profile_overview.html` | Profile view, generic records | UI pending / partial |
| `edit_business_information.html` | Business profile save | Partial generic record workflow |
| `business_locations_overview.html` | Location add/save generic records | Partial |
| `all_reviews.html` | Static review inbox/filter UI | UI pending / generic reviews records |
| `review_detail_response.html` | Local draft/publish-style records | UI pending / partial |
| `customer_feedback_issue_tracking.html` | Static issue UI | UI pending / generic feedback |
| `issue_resolution_details.html` | Internal note/resolution generic save | UI pending / partial |
| `review_collection_overview.html` | Static collection overview | UI pending / partial generic records |
| `send_review_invitations.html` | Queues generic record; provider not connected | UI pending / external configuration |
| `qr_code_generator.html` | Generates QR/public share URL, saved to records | Partial/mostly functional with Neon |
| `write_a_review.html` | Public review submission | Partial/functional where DB/auth link configured |
| `analytics_overview.html` | Static analytics UI | UI pending / no calculated data |
| `sentiment_analysis.html` | Static sentiment | UI pending |
| `competitor_overview.html` | Static/ generic competitor records | UI pending / partial |
| `competitor_comparison.html` | Static comparison | UI pending |
| `competitor_sentiment_benchmark.html` | Static benchmark | UI pending |
| `reputation_tools_overview.html` | Static reputation tools | UI pending |
| `website_widget_customisation.html` | Widget builder and public embed management | Superseded by Phase 08 status above |
| `automation_rules.html` | Static rules | UI pending / generic records |
| `team_management.html` | Static team UI | UI pending / normalized API not wired |
| `subscription_billing.html` | Static plans/billing; card update dialog | UI pending / external configuration |
| `notifications_activity.html` | Generic notifications read/unread | Partial generic workflow |
| `workspace_settings.html` | Generic settings save | UI pending / partial |
| `help_support.html` | Support form saved to Postgres | Partial/functional where DB/auth configured |

No missing `/screens/...` targets were found by the route inventory; local in-app links generally resolve to existing pages. The user asked for missing pages: several modules are absent rather than broken:

- dedicated products and variants;
- dedicated services;
- orders and purchase verification;
- integration marketplace and Shopify/WooCommerce/custom/API setup;
- widget library/builder/installations;
- customer Q&A;
- disputes/appeals/moderation case workflow;
- campaign builder and review-form builder;
- AI assistant, experience fingerprint, reports centre;
- plans/entitlements and billing history/invoices;
- account/privacy/security and audit-log workflows;
- help centre/documentation/ticket history.

## 5. Master-specification classification

### 5.1 Business platform architecture

| Requirement | Classification | Evidence/gaps |
|---|---|---|
| Dedicated business workspace separate from consumer site | **UI implemented but functionality pending** | Separate portal shell exists; normalized workspaces exist. |
| Multiple businesses under one account | **UI implemented but functionality pending / partially implemented** | Workspaces/memberships tables/APIs exist, but generic portal records lack `workspace_id` and UI switching is static. |
| Business switching | **UI implemented but functionality pending** | Static switcher is present; no persisted active workspace/tenant routing. |
| Multiple team members | **UI implemented but functionality pending** | Team page/static generic records; workspace members normalized API exists not wired. |
| RBAC | **Partially implemented** | Membership role column and limited route checks exist; role matrix, granular permissions and server enforcement across APIs are incomplete. |
| Business-specific subscriptions | **Not implemented** | Subscription tables/API exist, but no entitlements/billing enforcement. |
| Locations/branches | **Partially implemented** | Generic location page/records and normalized table/API exist; not consistently same source or UI-wired. |
| Shared public/consumer data | **Not implemented** | No shared consumer/business source-of-truth integration evidenced. |
| Tenant isolation | **Partially implemented / unresolved** | Session owner checks exist for generic records and workspace membership checks for normalized APIs; `portal_records` lacks workspace ID and normalized APIs are not used consistently. |

### 5.2 Global dashboard components

| Requirement | Classification |
|---|---|
| Navigation/header/business switcher/search/notifications/account/help/breadcrumbs/date ranges | **Partially implemented** |
| Tables/search/filter/sort/pagination/bulk/export | **Mostly UI implemented but functionality pending** |
| Dialogs/loading/empty/error/permission/subscription states | **Partially implemented** |

Specific gaps:

- global search is not an evidenced working cross-module search;
- pagination is not implemented consistently;
- exports are absent or static;
- no reusable server-backed table/filter/sort framework was evidenced;
- no systemic permission/subscription-restricted state was implemented.

### 5.3 Authentication and onboarding

| Requirement | Classification |
|---|---|
| Email/mobile sign-in, Google sign-in, password recovery, OTP | **Partially implemented**; email/password and reset exist; mobile/Google/OTP/SSO/passkey are pending/configuration-dependent |
| Secure session management | **Requires external configuration / partially implemented** | Neon proxy exists; deployed configuration and session hardening need verification |
| Registration fields/consent | **UI implemented but functionality pending** | Sign-up captures limited fields and generic profile record |
| Claim/search/duplicate prevention/status | **Not implemented** | Static claim page only |
| Verification/domain/GSTIN/documents/rejection/resubmission | **UI implemented but functionality pending / partially implemented** | Generic verification save/manual status; no domain/DNS/email/document/GST validation/resubmission workflow |
| Onboarding profile/products/team/integration/widget/review setup/progress | **UI implemented but functionality pending** | Checklist/static, normalized onboarding table/API exists |

### 5.4 Dashboard overview

**UI implemented but functionality pending**.

Static overview KPIs and charts exist, but calculated metrics, previous-period comparisons, date ranges, real review aggregation and integration/widget health are not evidenced. Several values appear demo/static and must not be treated as tenant data.

### 5.5 Review management

| Requirement | Classification |
|---|---|
| Review inbox/search/filter/types/assignment/tags/bulk/export | **UI implemented but functionality pending** |
| Business/product/service reviews | **Not implemented / partial** | generic review records exist; no typed catalog-linked review model/UI |
| Review details/living history/evidence/media/notes/assignment/issues | **UI implemented but functionality pending** |
| Response templates/drafts/history/AI approval | **UI implemented but functionality pending / partial API** |
| Disputes/appeals/report policy workflow | **Not implemented** |

Review response normalized API exists, but UI's hard-coded review ID/local generic save may not call it. Legitimate reviews must remain non-deletable by business: no evidence of destructive business review deletion.

### 5.6 Customer issues

| Requirement | Classification |
|---|---|
| Issue queues/categories/priority/assignment/deadline | **UI implemented but functionality pending / partial API** |
| Issue timeline, notes, responses, reopen/escalation/customer confirmation | **Partially implemented** | static issue UI and normalized tables/API exist, but only subset wired |
| Resolution analytics | **Not implemented** | no calculated business/customer-confirmed split |

The issue-detail "mark resolved" generic save is not the normalized issue status workflow. Customer confirmation and reopen/escalation APIs are absent.

### 5.7 Review collection

| Requirement | Classification |
|---|---|
| Collection overview | **UI implemented but functionality pending** |
| Invitations | **UI implemented but functionality pending / requires external configuration** |
| Campaigns/builder | **UI implemented but functionality pending** |
| Automations | **UI implemented but functionality pending** |
| QR generator | **Partially implemented**; generation/public submission appear functional with configured DB |
| Review form builder | **Not implemented** |

The send-invitation UI explicitly saves a queued generic record and no email/SMS delivery.

### 5.8 Analytics and intelligence

| Requirement | Classification |
|---|---|
| Reputation analytics/sentiment/experience fingerprint | **UI implemented but functionality pending** |
| Product/service intelligence | **Not implemented** |
| Recurring issue radar | **Not implemented** |
| Competitor intelligence | **UI implemented but functionality pending** |
| AI assistant | **Not implemented / API audit-only** |
| Reports | **Not implemented / normalized report record API only** |

Snapshot/report APIs exist, but no UI or calculated source pipeline was evidenced.

### 5.9 Products, services and locations

| Requirement | Classification |
|---|---|
| Product catalogue/details/variants | **Not implemented** | normalized table/API exists, but no dedicated functional UI |
| Service catalogue/details | **Not implemented** | normalized table/API exists, but no dedicated functional UI |
| Locations/branches | **UI implemented but functionality pending / partial** |

Check for existing modules: none of the 31 screens is a dedicated product/service catalog or product/service detail workflow. The generic saved-record mechanism is not sufficient.

### 5.10 Orders and purchase verification

| Requirement | Classification |
|---|---|
| Orders | **Not implemented** | normalized table/API exists, no dedicated UI |
| Purchase verification | **Not implemented** | normalized table exists; no evidence/private-evidence workflow |

### 5.11 Integrations

| Requirement | Classification |
|---|---|
| Marketplace | **Not implemented** |
| Shopify | **Not implemented / requires external configuration** |
| WooCommerce | **Not implemented / requires external configuration** |
| Custom website | **Not implemented / requires external configuration** |
| API/webhooks | **Partial metadata tables/APIs**; no delivery/signature verification/sync execution |
| Communication integrations | **Not implemented / requires external configuration** |

### 5.12 Website widgets

| Requirement | Classification |
|---|---|
| Widget library | **Not implemented** |
| Widget builder/customization | **UI implemented but functionality pending / partial API** |
| Installed widgets | **Not implemented** |

No signed embed or installed-domain verification flow was evidenced.

### 5.13 Public profile management

**UI implemented but functionality pending / partially implemented**.

Profile edit/view and generic record save exist, but public publish/change history/public sync/relevant public field model and consumer synchronization are absent.

### 5.14 Customer Q&A

**Not implemented**.

No dedicated screen or normalized API for questions, official answers, assignment or consumer synchronization.

### 5.15 Team and permissions

| Requirement | Classification |
|---|---|
| Team management/invite/roles/remove/activity | **UI implemented but functionality pending / partial API** |
| Detailed role catalogue/granular permissions | **Not implemented** |

Workspace membership API exists, but invitation acceptance/rejection, location access and server permission matrix are incomplete.

### 5.16 Subscription and billing

| Requirement | Classification |
|---|---|
| Plans/entitlements/limits | **Not implemented** |
| Billing/cycles/payment/invoices/GST/cancel/failed payments | **UI implemented but functionality pending / requires external configuration** |

No payment provider, signed webhook verification or server-side entitlement enforcement.

### 5.17 Notifications

**UI implemented but functionality pending / partially implemented**.

Generic notification records and mark-read exist. Event generation, preferences, destination routing and most notification types are absent.

### 5.18 Settings

| Requirement | Classification |
|---|---|
| Business settings | **UI implemented but functionality pending / partial** |
| Account settings/password/2FA/sessions/sign-out | **Partially implemented**; sign-out/password reset/sign-in exist; 2FA/session management not complete |
| Privacy/security/export/retention/consent/apps/access logs/deletion | **Not implemented / partial consent/audit tables** |
| Audit logs | **UI implemented but functionality pending / partial API** |

### 5.19 Help and support

**Partially implemented**.

Support form/ticket persistence exists with Neon Auth and database. Help centre search/documentation/setup guides/FAQ/ticket history/report technical issue are incomplete or absent.

### 5.20 Database and backend

**Partially implemented**.

Tables cover a broad set, but:

- `portal_records` is not workspace/business keyed;
- migrations include separate/parallel representations for locations, issues, reviews and widgets;
- public review-to-normalized review/workspace matching is not complete;
- no complete shared consumer/business source of truth;
- constraints/indexes exist but not all normalized entities have required indexes;
- transactional operations and pagination are incomplete;
- migration 001 may not be safely rerunnable (`CREATE TABLE`, unlike later `CREATE TABLE IF NOT EXISTS`) and 002 alters 001.

### 5.21 Security and privacy

**Partially implemented / requires external configuration**.

Positive findings:
- session proxy;
- CORS/origin mutation checks;
- public review rate limiting in-memory;
- body-size limits;
- secret-reference handling in integration metadata;
- support input validation;
- `.env.local` ignored.

Gaps:

- no production authorization test suite;
- normalized and generic API tenant isolation not proven end-to-end;
- no uploaded-evidence secure-storage/signed-URL workflow;
- no webhook signature verification;
- no encryption/secret manager implementation evidenced;
- in-memory rate limiting is non-distributed;
- no complete audit/security event pipeline;
- no retention/deletion workflows;
- no DPDP professional/legal review.

### 5.22 Functional and quality requirements

**UI implemented but functionality pending / partially implemented**.

- consumer site preserved separately? no integration audit of `/Users/gokul/Documents/Verity` was included in this dashboard audit.
- responsive UI appears largely present.
- loading/empty/error/permission states inconsistent.
- realistic seed/demo values are widespread and sometimes indistinguishable from data.
- production monitoring/structured logging/background jobs incomplete.
- tests cover build/migration names, not critical workflows or isolation.

### 5.23 Development and testing

**Partially implemented**.

Build/test route checks pass. Missing:

- database/API integration tests;
- authenticated workflow tests;
- tenant/RBAC isolation tests;
- review response/purchase/verification tests;
- provider failure/webhook tests;
- subscription entitlement tests;
- responsive/accessibility testing;
- lint/type checks (project is plain JS/static HTML).

## 6. Navigation and interaction findings

### 6.1 Working or acceptable

- no missing `/screens/...` targets found by the static route inventory;
- `app.js` aliases normalize many older screen names;
- local route check in `scripts/build.js` passes;
- representative pages return HTTP 200;
- support form and health/API smoke checks are evidenced.

### 6.2 Broken or incomplete navigation

- sidebar and page links can appear to work but lead to static pages with no matching backend workflow.
- Workspace switcher is client-side/static and does not set active tenant context.
- `find_claim_business.html`, onboarding and verification flows do not complete normalized `claims`, `onboarding` or `verification` APIs.
- Team, billing, notifications, settings, profile and many generic pages do not use normalized APIs.
- Several app routes/aliases may exist in UI but not have corresponding normalization/API flows.
- No global search/route was evidenced.

### 6.3 Placeholder/mock behavior

Examples include:

- hard-coded UrbanNest/Claire/VR-2026/ISS-409 and Chicago/Austin demo identities;
- static KPIs and charts;
- local “Awaiting platform connection” review-response behavior;
- explicit “not configured” delivery/billing dialogs;
- generic Add/Edit/Delete record panels injected into pages;
- card update/SSO/passkey dialogs rather than implemented flows;
- `send_review_invitations.html` queue status clearly says provider not configured;
- notification read state is generic record update.

## 7. Database/API consistency findings

- Generic `portal_records` resources are owner-scoped and used by `public/app.js`.
- Normalized workspace APIs use membership checks and are separate from generic portal-record APIs.
- `portal_records` has `owner_user_id`, while normalized entities have `workspace_id`; no reliable join maps a workspace to a portal record.
- Public QR review records are attached by QR owner user ID, not workspace ID.
- Normalized review response API tries to join `portal_records` to workspaces via workspace owner user ID, not a durable workspace/record foreign key.
- Customer issue normalized tables are workspace keyed, but portal issue records are owner keyed.
- Public profile/product/service/review/issue types are not fully synchronized.
- Generic API allows CRUD for known resource names but does not validate resource-specific schemas.
- GET record APIs are capped at 200 with no normal pagination contract.
- Dynamic normalized APIs exist, but most corresponding pages do not call them.
- Migration 003–010 are added, but live application of all migrations and referential behavior was not confirmed.

## 8. Prioritized remaining-development checklist

### P0 — tenant model, authentication, RBAC and data integrity

- [ ] Define canonical business/workspace data model and active-workspace context.
- [ ] Add `workspace_id/business_id` to portal records and all owner-scoped data, or migrate generic portal records into normalized tables.
- [ ] Remove/replace owner-only tenant assumptions for data shared across memberships.
- [ ] Make QR/public review records, profile records and review records workspace-aware.
- [ ] Enforce active workspace membership and role on every API.
- [ ] Implement granular roles: Owner, Administrator, Review Manager, Customer Support, Marketing Manager, Analyst, Developer, Read-only Viewer.
- [ ] Define/implement location access.
- [ ] Implement invitation create/accept/reject/revoke and remove access.
- [ ] Implement server-side tests for cross-user/cross-workspace unauthorized access.
- [ ] Decide whether Neon Auth user ID is canonical and add referential-safe membership handling.
- [ ] Decide and implement account/mobile/Google/OTP/SSO/passkey scope and provider configuration.

### P1 — core review and customer workflows

- [ ] Replace hard-coded/hybrid generic review response save with normalized review response APIs.
- [ ] Wire review inbox filters, types, assignment, tags, unread/awaiting/responded/reported states.
- [ ] Add business/product/service typed reviews and variant/service linkage.
- [ ] Implement review detail: evidence/media/history/internal notes/team assignment/issues.
- [ ] Add saved response templates, drafts, edit history and publishing.
- [ ] Implement human approval for AI responses.
- [ ] Implement disputes/appeals/report Review with supporting evidence/status/decision/appeal.
- [ ] Wire issue create/list/update/status/deadline/assignment/reopen/escalation/customer confirmation.
- [ ] Separate business resolution and customer-confirmed resolution in analytics.
- [ ] Implement resolution analytics and recurring issue radar.
- [ ] Ensure business UI cannot delete/edit legitimate reviews or independently modify ratings/verification.

### P1 — dashboard and public profile

- [ ] Replace demo KPIs/charts with real workspace queries and explicit date-range/comparison model.
- [ ] Implement overview loading/empty/error/permission states.
- [ ] Wire profile publish/update/change history and profile completion.
- [ ] Synchronize approved public profile fields with consumer source of truth.
- [ ] Prevent business editing of reviews, ratings and verification labels.
- [ ] Implement public profile preview and verification-status presentation.

### P1 — products, services, locations and orders

- [ ] Create dedicated product catalogue/details/variant routes or integrate existing intended module correctly.
- [ ] Create dedicated service catalogue/details routes.
- [ ] Use normalized or migrate generic location data into one source.
- [ ] Implement orders.
- [ ] Implement purchase verification with private evidence and signed URLs.
- [ ] Implement review-to-order/customer/product/service verification linkage.
- [ ] Add customer and order export/pagination/filtering.

### P1 — review collection

- [ ] Wire campaign builder/list/status.
- [ ] Implement review invitation create/send/schedule/status/delivery events.
- [ ] Configure email/SMS/WhatsApp and opt-out handling.
- [ ] Implement review form builder and channel-specific fields.
- [ ] Implement automations execution and audit.
- [ ] Add QR form configuration and active/inactive link management.
- [ ] Implement provider delivery failure/retry/webhook states.

### P2 — integrations

- [ ] Build integration marketplace and configuration/setup pages.
- [ ] Implement Shopify OAuth/app/sync.
- [ ] Implement WooCommerce OAuth/plugin/API/sync.
- [ ] Implement custom website setup/API credentials.
- [ ] Implement API keys, scopes and rotation.
- [ ] Implement webhook endpoints, HMAC/signature verification and replay handling.
- [ ] Implement communication provider OAuth/configuration.
- [ ] Implement sync worker/log UI and retries.

### P2 — widgets

- [ ] Build/extend widget library.
- [ ] Build separate functional widget builder.
- [ ] Implement widget preview/publish/install routes.
- [ ] Generate signed embed/install tokens.
- [ ] Implement domain verification and installed-widget list/status.
- [ ] Implement CSP/embed CDN deployment.

### P2 — analytics and reports

- [ ] Replace static analytics with real calculated snapshots.
- [ ] Implement reputation, sentiment, experience fingerprint, product and service intelligence.
- [ ] Implement recurring issue radar.
- [ ] Implement competitor data ingestion/comparison/benchmark.
- [ ] Implement AI provider configuration and human-approved suggestions.
- [ ] Implement report generation/export/history.
- [ ] Clearly separate stored/imported/provider/calculated metrics.

### P2 — Q&A

- [ ] Add normalized questions/answers/entities.
- [ ] Implement incoming/unanswered/answered filters.
- [ ] Implement official response history/report inappropriate content.
- [ ] Implement team assignment/product/service linkage.
- [ ] Synchronize answers with consumer site.

### P2 — billing and subscriptions

- [ ] Implement plan catalogue, entitlements and usage limits.
- [ ] Implement workspace-specific subscription state.
- [ ] Enforce entitlements and limits server-side.
- [ ] Integrate an Indian-capable payment provider.
- [ ] Verify signed payment/subscription webhooks.
- [ ] Implement payment methods, upgrade/downgrade/cancel/renewal.
- [ ] Implement invoices, GST data and INR/tax architecture.
- [ ] Implement failed payment states and reconciliation.
- [ ] Ensure paid status cannot affect ratings/moderation/ranking.

### P2 — notifications

- [ ] Generate notifications for all master-spec events.
- [ ] Add notification preferences and delivery channels.
- [ ] Add destination links per notification.
- [ ] Implement read/unread/archive server workflows.
- [ ] Remove/replace demo/static notifications.

### P2 — settings/account/security/privacy/audit

- [ ] Implement business settings (language/time zone/currency/review collection).
- [ ] Implement account personal info/mobile/password/2FA.
- [ ] Implement active sessions/revoke/sign out.
- [ ] Implement data export/retention/deletion/closure workflows.
- [ ] Implement consent records and opt-out.
- [ ] Implement connected applications.
- [ ] Implement access logs/security events.
- [ ] Build audit-log UI and central write pipeline.
- [ ] Ensure audit records cover permission/profile/response/integration/billing/security changes.

### P2 — help and support

- [ ] Build searchable help centre and FAQs.
- [ ] Add integration/widget setup guides.
- [ ] Add support ticket history/status.
- [ ] Add technical issue reporting.
- [ ] Separate support ticket owner/workspace and authorization.

### P3 — global components and quality

- [ ] Create reusable nav/header/search/breadcrumb/date-range/table/filter/pagination components.
- [ ] Implement global search.
- [ ] Implement exports and bulk actions.
- [ ] Standardize loading/empty/error/permission/subscription states.
- [ ] Remove or clearly label demo/static values.
- [ ] Improve accessibility and keyboard operation.
- [ ] Add responsive and browser smoke tests.
- [ ] Add monitoring and structured logging.

### P3 — security/privacy and production readiness

- [ ] Implement secure evidence/document upload and private storage.
- [ ] Implement signed URLs and access logging.
- [ ] Implement secret manager/KMS encryption for credentials.
- [ ] Implement webhook signing and replay protection.
- [ ] Replace in-memory/public-IP throttling with distributed production rate limiting.
- [ ] Complete RLS/equivalent tenant isolation.
- [ ] Complete deletion/retention/consent workflows.
- [ ] Add content/security headers and CSP appropriate for widgets.
- [ ] Run threat modelling/security review.
- [ ] Obtain professional DPDP/consumer communication legal review.

### P3 — testing

- [ ] Add auth and session tests.
- [ ] Add workspace-switch and cross-tenant isolation tests.
- [ ] Add RBAC tests for every protected API.
- [ ] Add review response and review integrity tests.
- [ ] Add issue lifecycle/customer-confirmation tests.
- [ ] Add QR/public review and opt-out tests.
- [ ] Add invitation provider failure/retry tests.
- [ ] Add webhook signature/replay tests.
- [ ] Add subscription entitlement tests.
- [ ] Add migration upgrade/rollback tests.
- [ ] Add browser end-to-end, accessibility and responsive tests.

## 9. External configuration requirements

- Neon Auth base URL/JWKS/database credentials and production environment;
- email/SMS/WhatsApp provider credentials and templates;
- AI gateway/provider;
- payment processor and secure webhook secret;
- Shopify/WooCommerce/custom integration credentials;
- widget CDN/embed signing and domain verification;
- secret manager/KMS;
- object/document storage;
- monitoring/error tracking;
- distributed rate limiting/cache/queue/background jobs;
- professional legal/compliance review.

## 10. Known limitations and unresolved issues

- Live Neon schema state and migration application are not fully evidenced.
- Authenticated browser flows were not executed.
- Static/demo values can be mistaken for real analytics or customer data.
- Normalized and generic data paths are parallel and inconsistent.
- The master specification's full consumer-website preservation/shared-source requirement cannot be audited here until `/Users/gokul/Documents/Verity` is inspected together with this portal.
- “Fully implemented” is not assigned to broad modules in this audit.

## 11. Workspace data connection phase — implementation status

This section supersedes earlier page-level “static” assessments where the status below has changed. It does **not** mark the requested phase complete: multiple screens and end-to-end workflows remain disconnected or integration-dependent.

### Database/authentication/tenant foundation verification

- Migrations 003–014 are recorded as applied in `portal_schema_migrations`; the 014 legacy backfill ran transactionally and contains duplicate guards.
- The live two-account tenant-isolation integration test passed when run with `FOUNDATION_INTEGRATION=1`.
- The baseline test command skips that live integration by default.
- This verifies the exercised membership/workspace-record isolation path; it is not evidence that every API route, role, or browser flow has been audited.
- Live aggregate counts after migration 014: 1 normalized location, 0 normalized reviews, 0 review invitations, and 0 review responses linked to normalized reviews. No legacy review/invitation/response rows were counted as migrated for this database.
- Authenticated browser workflows remain unverified: the available browser session is unauthenticated and no authorized test-account session was provided.

### Page-by-page status

| Page/module | Status | Current scope and known gaps |
|---|---|---|
| Dashboard Overview | **Connected, partial** | Workspace metrics derive from normalized reviews/responses and the selected date range. No comparative-period reporting or complete activity feed. |
| Business Profile Overview | **Connected, partial** | Reads normalized workspace profile and renders live data; consumer-site publication and public profile preview are not connected. |
| Business Information | **Connected, partial** | Profile changes persist to the normalized profile API; no consumer-site sync or profile change history. |
| Business Locations | **Connected** | Replaced the three fictional branches with normalized workspace locations; list, create, edit and permitted delete use the catalog API. Ratings, verification, branch managers and QR links are not location-backed. |
| Reviews | **Connected, partial** | Normalized review list, server filtering/search/sort/pagination and workspace metrics. Full moderation, assignment, bulk operations and review integrity workflows remain incomplete. |
| Responses | **Connected, partial** | Response drafts persist against normalized reviews. Publishing/synchronizing a response to the consumer website is not implemented. |
| Collect Reviews | **Connected, partial** | Campaign, invitation, template and automation records persist in normalized tables. Delivery, scheduling execution, provider callbacks and opt-out processing are not implemented. |
| Analytics & Insights | **Connected, partial** | Overview calculations use normalized review data and date filters. Advanced reports, sentiment/AI analysis, exports and benchmark ingestion remain incomplete. |
| Customers / Issue Tracking | **Connected, partial** | Workspace-scoped customer issue read/create/update/event/delete flows are wired. A normalized customer-contact/CRM directory and full customer-facing resolution workflow are absent. |
| Competitor Analysis | **Connected, partial** | Competitor records are workspace-scoped and persist. External competitor ratings/reviews/benchmarks and comparison ingestion are not implemented. |
| Reputation Tools | **Connected, partial** | Widget definitions, installations and tracked usage are workspace-backed; unrelated reputation tools remain unconfigured. |
| Automation | **Connected, partial** | Rules persist and can be listed/edited/deleted. There is no rule execution engine, scheduler or delivery integration. |
| Team Management | **Connected, partial** | Workspace membership data is rendered and invitation records persist. Email delivery, complete invite acceptance/revocation, granular role editing and location access are incomplete. |
| Workspace Settings | **Connected, partial** | Workspace settings persist in normalized preferences; account security, sessions, 2FA and complete preference coverage remain incomplete. |
| Subscription & Billing | **Disconnected** | Static billing UI only; no payment provider, invoice workflow or server-side entitlement enforcement. |
| Notifications | **Partial** | Existing generic notification behavior remains; no complete normalized event/delivery pipeline. |
| Sentiment Analysis | **Disconnected** | Static demonstration content; no analysis provider or normalized calculation pipeline. |
| Competitor Comparison / Sentiment Benchmark | **Disconnected / partial** | No external data ingestion or verified comparison metrics. |
| Website Widget Customisation | **Connected, partial** | Phase 08 adds builder/public embed/install management; production migration/configuration and trusted review-submission attribution remain pending. |
| Review Invitation Sender | **Partial** | Invitation records can persist; delivery requires an email/SMS provider and is not active. |
| QR Code Generator | **Partial** | Existing generation/public-link path remains; location-specific links and complete management are not connected. |
| Public Review Submission | **Partial** | Public submissions can enter normalized reviews where the database/workspace mapping is configured; broader consumer-site synchronization remains unverified. |
| Issue Resolution Details | **Partial** | Normalized issue events/notes are supported; complete resolution confirmation, escalation and history UX remain incomplete. |
| Business Ownership Verification | **Disconnected / partial** | Verification UI is not a complete normalized evidence/review workflow. |
| Business Claim / Onboarding | **Disconnected** | Claim, verification and onboarding screens do not complete their corresponding workflows. |
| Help & Support | **Partial** | Support requests persist, but help-centre content and complete workspace-scoped ticket history/status workflows are absent. |
| Account sign-in / reset | **Partial, configuration-dependent** | Email/password session and reset routes exist; authenticated browser verification was unavailable. SSO, passkeys, MFA and mobile/Google login are not complete. |

### Legacy data and remaining disconnected functionality

- Migration 014 backfills eligible legacy locations, invitations and review responses linked to already-normalized reviews. The configured database currently reports no eligible review/invitation/response rows in those normalized tables.
- `portal_records` has **not** been removed. QR metadata and other legacy/support/verification/notification resources still depend on it, and those records have not all been safely mapped to normalized domain models. Removing it now would risk data loss or broken workflows.
- Profile/review/response changes are not synchronized to the consumer website. This requires a shared consumer/business data contract and deployment/credentials for that service.
- Email/SMS/WhatsApp delivery, external competitor data, AI/sentiment analysis, billing, widgets/domain verification and production notifications require provider configuration or implementation.
- Business switching refreshes the active workspace context and connected workspace data; authenticated browser persistence/switching has not yet been exercised in this session.
- API membership checks and the live isolation test provide coverage for selected paths, not a complete route-by-route permission audit or full cross-tenant browser test.

### Validation for this phase

- `npm test`: passed (4 tests passed, live isolation test skipped by default).
- `FOUNDATION_INTEGRATION=1 npm test`: passed (5 tests; includes live two-account tenant-isolation integration).
- `npm run build`: passed.
- `node --check server.js` and `node --check public/app.js`: passed.
- `git diff --check`: passed before the final location-screen cleanup; rerun after final edits.
- `npm run db:migrate`: applied `014_workspace_legacy_backfill.sql`; 001–013 were already recorded as applied.
- Browser: login screen loaded successfully. No authenticated account/session was available; authenticated workflows, API failure UI, business switching, persistence through browser reload, and cross-tenant browser requests were not verified.

**Phase result: incomplete.** Core profile/review/metrics/location/issue/collection workflows are partially connected to workspace APIs; the disconnected pages, external-provider workflows, full role audit and authenticated browser tests listed above remain.
