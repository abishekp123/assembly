# Engineering ledger

| Milestone | Acceptance gate | Progress |
| --- | --- | --- |
| 0 • Foundation | Local engine, database, official embedded app, checks and CI configuration | Local checks and hosted CI validated |
| 1 • Hardware data and compatibility | Evidence-backed rules across eight categories with unknown-data coverage | Two bounded profiles implemented. Radiators and complex layouts outstanding. |
| 2 • Optimization | Independently verified CP-SAT results match bounded exhaustive enumeration | Implemented for both profiles, 512-variant input cap. |
| 3 • Intent | Structured extraction, clarification, evaluation and offline form | Engine, provider adapter and shopper brief implemented. Live provider evaluation pending. |
| 4 • Shopify | Tenant isolation, synchronized variants, reconciliation and verified webhooks | Implemented. Development-store catalog verified. |
| 5 • Storefront | Accessible configuration, comparison, replacement and cart recovery | Development storefront and 8/8 real cart quantity increments verified. |
| 6 • Evaluation | Reproducible correctness, failure and performance measurements | Synthetic performance rerun, offline failure coverage and real Shopify cart acceptance complete. |
| 7 • Release | Clean setup, storefront demo and deployment review | Development demo and release notes complete. Production setup and authorization remain open. |

Milestones record implementation order. The public portfolio repository is abishekp123/assembly. The migrated May–September commit dates are approximate. See the [migration disclosure](../README.md#repository-history).

## Foundation validation

PostgreSQL 17 and FastAPI started through Compose. Alembic upgrade was repeatable. Both probes returned HTTP 200, the offline run passed two tests, and the real database profile passed one. Ruff and strict mypy passed. The official Shopify scaffold passed npm ci, Prisma generation, ESLint, TypeScript and production bundling. An isolated launch using dummy local app settings returned its HTTP 200 login page. Authenticated installation requires a linked development app and store.

Shopify CLI 5.1.0 is available inside the app environment. The Codex marketplace did not list the toolkit plugin. Installed the official standalone skill from Shopify commit 0388268a61051d1e8400996a58b0e3590c1e1500. Used its documentation search, validated the app home components and checked both lifecycle topics against its 2026-10 Admin schema. The GitHub Actions workflow has local equivalents. Hosted runs are tracked in PROGRESS.md.

## Hardware milestone

Implemented eight versioned specification categories, evidence records and separate snapshot offers. Platform and air-cooled desktop rules run offline through a JSON CLI. The synthetic boundary case produced 58 passing checks at CAD 800.00. Manufacturer facts from AMD and MSI exercise three positive checks and unresolved firmware. These records are technical fixtures, not purchasable inventory. The offline suite passed 46 cases, including two Hypothesis properties. Ruff formatting/lint and strict mypy passed. TestClient currently emits one upstream httpx deprecation warning.

## Solver milestone

Implemented one-worker CP-SAT selection with configurable objectives, three distinct alternatives, power/connector constraints, an independent whole-build verification pass and a bounded exhaustive oracle. Thirteen solver tests passed, including 45 generated catalog comparisons and explicit timeout/exhaustion tests. Seven measured seeds per size (16, 100, 500) produced 21 optimal results. Raw results and price baselines are in evaluation/reports/solver-local.json.

## Intent and local HTTP milestone

Added provider-independent review drafts, a deterministic parser, an explicit live-only OpenAI Structured Outputs adapter and a structured request form through local OpenAPI. The HTTP contract accepts ordinary JSON for intent, verification and optimization. Request bodies are bounded and validation errors omit raw values. External calls require the intent CLI live flag. Catalog text and Shopify credentials never enter the extraction prompt.

The offline suite passed 79 tests, including eight original extraction briefs, provider failure/usage tests with HTTP mocks and normal HTTP entry-point tests. These fixtures measure parser behavior only. OpenAI accuracy and billing have not been measured. A dedicated shopper form and authenticated storefront flow are still pending.

## July milestone • PostgreSQL timestamp regression

Confirmed that SQLAlchemy does not recognize the named parameter in a postfix-cast expression. Explicit CAST expressions now bind all three timestamps. PostgreSQL tests cover atomic publication and replay, tenant isolation, old/new/null webhook times and BIOS attestation edits, preservation and clearing. Local database and gateway credentials were rotated in place. The existing PostgreSQL volume was retained. See PROGRESS.md for current validation and live commerce state.

## July milestone • Live development seeding

Verified the designated development shop GID and organization 249916062 with Shopify CLI. Its base currency is USD. The dry run identified 33 creates. All 32 technical mappings passed the engine schema. Seeded 33 tagged products with tracked variants and published them to Online Store. A read transport failure interrupted the initial run after three products. Reconciliation by handle and SKU reused those three, created the other 30 and preserved IDs. A full repeat reported 33 unchanged with zero writes. Read retry is bounded. Ambiguous writes require a fresh lookup. Unrelated handle collisions fail closed.

## July milestone • Verified configuration against Shopify variants

App and operator reconciliation use the same readCatalog and tenant gateway. A real development-store response had a null product URL despite confirmed Online Store publication. Catalog and live-offer reads now query the channel publication explicitly. The proxy uses a relative route. Synthetic evidence requires an explicitly named shop and explicit opt-in. Stale or invalidated snapshots fail closed at configuration and cart validation.

Published PostgreSQL catalog: 33 scanned, 32 mapped, one intentionally unmapped, zero rejected and 30 synthetic. Three optimal 8-part alternatives passed 58 modeled checks each with USD totals of 1,242, 1,257 and 1,282. The run matched live fixture prices and quantities, excluded the out-of-stock GPU, rejected invalid requirements, distinguished the timeout and zero budget, and reported unknown BIOS for the manufacturer pair. No physical inventory attestation was supplied. See evaluation/reports/development-store-configuration.json.

## August • Storefront contracts and cart verification

`1cbd179` restricts the signed Shopify proxy cart payload to distinct variant GIDs and preserves the brief's manufacturer exclusions during engine revalidation. Missing live offers and zero or unknown stock on synthetic variants block submission. PostgreSQL coverage exercises these results. `d167243` restores step visibility and the structured path, sends locks and replacement exclusions to the solver, invalidates obsolete cart selections, and checks market currency. It revalidates the eight variants, seeks acknowledgement of price changes, tags Ajax lines for recovery, and reads back exact quantities before confirming. The configurator bundle loads on the first interaction to meet Shopify’s app block asset check. `59adc43` checks that the selected build still uses the current catalog publication and that each revalidated variant retains its component category.

The designated development store was reconciled without reseeding. The refreshed USD catalog contains 32 mapped variants, 30 synthetic, and one unmapped. Three eight-part baseline builds passed 58 checks each. Three re-optimized builds held the selected CPU and replaced the GPU, passing 67 checks each. An independent Shopify Admin read confirmed current price, availability and requested quantity one for each of eight variants in a USD 1,582 build. The tenant API test did not add anything to a cart. The manufacturer pair's installed BIOS remains unknown.

## September • Targeted regression and live gate

Four mocked Playwright scenarios passed on Chromium and WebKit. The Docker and local checks passed 82 offline engine cases, 3 PostgreSQL cases and 6 Shopify cases, plus Ruff, mypy, ESLint, TypeScript, app builds and Theme Check. Shopify CLI rejected the locally configured storefront password after identifying the linked store. The storefront, signed proxy, real Ajax cart and screenshots still require a successful preview. See PROGRESS.md for the exact resume steps. The app was not released.

## August • V8 live acceptance retry

On November 28, 2026, the engine and PostgreSQL were healthy on the `805046d` checkpoint. The documented CLI launcher loaded the updated storefront password from the ignored app env file, but Shopify CLI rejected it for the linked Assembly store. A separate request through Shopify’s storefront password form also left a fresh session locked. Live storefront acceptance remains pending at 0/8 cart variants. September reliability and release work awaits live acceptance. See PROGRESS.md for the password check and the exact cart verification steps.

## August • Development preview restored

The updated storefront password allowed Shopify CLI to configure the host theme. A nested ignored cache tripped the extension directory allowlist; moving it outside the extension restored the local preview. The host is a development theme. Shopify reconciliation published 32 mapped variants, including 30 synthetic variants, in USD. The preview served the Shopify theme, but the home page lacked the configurator block. The live proxy reached the application and returned a storefront error with no offline merchant session present. The app rejected a direct unsigned request with HTTP 400. The Chrome connection was unavailable. The next acceptance step is to initialize the app in the store’s Admin, add the app block to the development theme, then verify signed calls and the eight-line storefront cart. See PROGRESS.md.

## August • Live storefront and eight-variant cart acceptance

Authenticated Chromium exercised the real Shopify development theme and signed App Proxy. Live configuration exposed an exhaustive Zod enum record requiring all eight slots even for an empty or one-category lock. At `9ca1141`, sparse lock and owned-part maps now pass validation without accepting unknown categories. An established offline merchant session served summary, intent, configure and cart-validate requests.

Three solutions remained independently compatible after the CPU lock and GPU replacement, with 67 checks each. Live Shopify offers confirmed the selected synthetic build at USD 1,582. The actual Ajax cart increased by one unit for each of eight expected variant IDs. An independent read in the same browser context confirmed all increments and preservation of a separate synthetic item. The Shopify cart page rendered and the trial stopped before checkout.

## September • Storefront visual refinement

At `220ca2e`, live Chromium exposed undersized type inherited from the theme root. The configurator now has readable relative type, clear action hierarchy, larger touch targets and an accessible scroll region above the build cards. Verified layout and keyboard focus on the actual development storefront at desktop and 390 px widths. The four mocked browser scenarios and the CLI theme extension build passed.

## September • Release validation and demonstration

The opt-in Playwright runner verifies the signed storefront, locks, replacement, live offer validation and Shopify cart readback in a fresh browser context. In the development store, re-submitting the same build issued no second add request and left all quantities unchanged. Saved sanitized desktop, mobile and cart captures under docs/screenshots.

The boundary review confirmed that the route derives the tenant from Shopify’s SDK-authenticated session. Shopper-supplied merchant identity is ignored. The live unsigned request returned HTTP 400, and the PostgreSQL integration suite validated tenant isolation. 82 offline engine cases, 3 PostgreSQL cases, 12 Shopify cases and 4 mocked Playwright scenarios passed. Existing coverage exercised timeout, provider fallback, stale inventory, price acknowledgement, and recovery from incomplete or ambiguous Ajax writes.

The release benchmark reran 21 optimal synthetic solves. The seven 16-variant samples matched the exhaustive oracle. Methodology and raw results are under evaluation/. The development demonstration is validated. The production handoff documents persistent session storage, ingress controls, privacy, monitored reconciliation and approval requirements. See docs/demo.md.

## September • V10 storefront product design

The design direction at `08e7b84` shaped the original Assembly identity, illustrated entry, grouped brief, comparison, focused workspace, evidence and order review. The dedicated development theme now provides the shell, typography and cart styling. It preserves Shopify’s native cart and limits presentation changes to the development theme. WOFF2 files live in the theme because the app extension upload rejects them. Licenses, the reproducible theme update and final asset sizes are documented.

The installed preview was reviewed at desktop and mobile sizes before and after the redesign. Live acceptance verified layout at 1440, 1280, 768, 390 and 320 px, the signed proxy, the retained CPU lock, GPU replacement, 67 checks per re-optimized build, and 8/8 actual cart increments with the unrelated line preserved. Duplicate submission produced no new cart add. The run stopped at the Shopify cart. Back-office and engine behavior continue through the existing routes.

## Portfolio verification • December 6, 2026

The portfolio README uses the measured release report and actual storefront captures. Interview notes distinguish deterministic hardware verification, tenant isolation and cart recovery from unmeasured AI extraction accuracy. Added the existing mocked Chromium and WebKit suite to GitHub Actions. The engine, Shopify build and migrated PostgreSQL checks remain in the workflow.

Local checks passed 82 offline engine tests, 3 PostgreSQL integration tests, 12 Shopify tests and 4 mocked browser tests. The authenticated development preview used a replacement development theme with the existing Assembly shell. The refreshed tunnel let the browser exercise the signed proxy, three verified builds, CPU lock and GPU replacement, and 8/8 live cart additions. The unrelated line stayed intact and the duplicate retry issued no second add. Recorded the shopper flow on the development store and stopped at the cart.
