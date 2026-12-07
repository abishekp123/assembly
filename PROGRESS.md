# Assembly progress

The May–September labels organize milestones. The migrated commit dates represent an approximate timeline. See the [migration disclosure](README.md#repository-history).

| Milestone | Current state |
| --- | --- |
| May — foundation | Official Shopify app, FastAPI, PostgreSQL and CI. |
| June — engineering | Two compatibility profiles, independently validated CP-SAT search and bounded exhaustive comparisons. |
| July — commerce infrastructure | Structured intent, authenticated catalog gateway, webhook invalidation, overrides and transaction-safe publication. |
| August — storefront | Shopper workflow and cart verification implemented. Shopify Admin reads and solver work verified. The development storefront and real cart passed live acceptance. |
| September — release | V10 product polish and live Shopify verification complete for the development demo. Production setup and authorization remain open. |

## Validation checkpoint • November 26, 2026

Implementation checkpoints on `master` are `1cbd179` (server cart validation), `d167243` (storefront workflow and cart recovery), and `59adc43` (catalog change detection). Hosted engine and Shopify checks passed for the V7 checkpoint `805046d`. [Actions run 45929751419](https://github.com/abishekp123/assembly/actions/runs/45929751419)

- **Local checks** — 82 offline engine tests, 3 PostgreSQL integration tests, 6 Shopify tests and 4 mocked Playwright scenarios passed. Ruff, strict mypy, ESLint, TypeScript, the Docker production app build, Shopify extension build and Theme Check passed. Engine liveness and readiness returned HTTP 200.
- **Shopify catalog and solver** — Reconciled the designated store without reseeding. The current USD snapshot has 32 mapped variants (30 synthetic), 1 unmapped and 0 rejected. Three baseline 8-part solutions passed 58 checks each at USD 1,242, 1,257 and 1,282. The manufacturer pair remained unresolved on installed BIOS. The offline intent parser interpreted a USD brief through the tenant API. Three re-optimized builds kept the same locked CPU, excluded the original GPU and passed 67 checks each.
- **Cart** — The Shopify Admin live-offer reader and engine validated 8 exact variants at USD 1,582 with requested quantity 1 each. This used a tenant API call and Shopify Admin reads. The actual Shopify storefront cart and signed App Proxy remain unverified. Cart revalidation also rejects builds generated before a catalog republication. Mocked browser tests exercised price acknowledgement, stale inventory, rapid duplicate clicks, a partial Ajax failure, a lost response and preservation of existing items.
- **Preview blocker** — Shopify CLI confirmed the Assembly org, app and `assembly-demo-ees1knuh.myshopify.com` identity, then rejected the configured storefront password. Theme block rendering, signed proxy requests and authentic storefront/cart screenshots await preview access.
- **Known limits** — Browser recovery uses a private line property and readback in the shopper’s tab. Shopify Ajax writes have no transaction with live validation, so changes between validation and add can require cart review. The preview compares store and cart currency and stops on a mismatch. Inventory can change before checkout.

## Live acceptance retry • November 28, 2026

Shopify CLI again identified the Assembly dev store and rejected the storefront password before starting the preview. The documented two-file Node launcher loaded the same nonempty value as the ignored app env file, without surrounding whitespace or line breaks. An isolated session also submitted the configured value to Shopify’s storefront password form with its session and form token. The store stayed behind the gate. The engine and PostgreSQL were healthy. The theme block, signed proxy, real cart (0/8 verified) and screenshots still await preview access.

## Live preview restored • November 28, 2026

The updated storefront password worked. Shopify CLI rejected an ignored `.shopify` cache inside the extension; moving it into the app’s ignored cache directory allowed the development preview to start. The [local preview](http://127.0.0.1:9293/) returned HTTP 200 with the Shopify theme. The preview home page currently has no PC configurator block. Reconciliation published 32 mapped variants (30 synthetic) in USD. Engine and PostgreSQL are healthy.

Shopify forwarded a proxy request to the app, but the storefront returned HTTP 500 and the app had no offline merchant session. An unsigned direct request to the local app returned HTTP 400. Signed App Proxy success, Shopify cart acceptance (0/8) and screenshots remain pending. The Chrome connection reported a missing browser network policy and the in-app browser was unavailable.

## August live acceptance • November 28, 2026

At `9ca1141`, the offline merchant session is established and the PC configurator renders in the development theme. Playwright used the authenticated Shopify CLI preview. Signed summary, intent, configure and cart validation succeeded. Initial configuration exposed an exhaustive Zod category map. The proxy now accepts empty and partial lock/owned maps and rejects unknown categories.

Three original builds were independently compatible. Locking the CPU and replacing the GPU produced three builds retaining that CPU and excluding the original GPU, each passing 67 checks. Live Shopify price and availability validation confirmed a fully synthetic USD 1,582 build. Independent readback of the same session’s Shopify `cart.js` verified all eight exact variants at +1 each and the seeded unrelated line at its original quantity. The actual Shopify cart page rendered. No checkout was attempted.

## September visual validation • November 28, 2026

At `220ca2e`, the live theme exposed typography that made component names, prices and controls too small. Updated sizing, button hierarchy and touch targets. Moved comparison ahead of the long build cards and kept component names visible while scrolling. Live Chromium checked desktop and the keyboard-focusable comparison at 390 px. The four mocked Chromium/WebKit scenarios and Shopify Theme Check passed.

## September reliability and readiness • November 28, 2026

- **Checks** — 82 offline engine cases, 3 PostgreSQL cases, 12 Shopify cases and 4 mocked Playwright scenarios passed. Ruff, strict mypy, ESLint, TypeScript, production app build and Theme Check passed.
- **Live repeat** — The opt-in Chromium runner proved 8/8 quantity increments and preserved one unrelated line. A second submission did not issue another cart add or change quantities. The Shopify cart page displayed the nine-item result. Signed proxy verification passed. Direct unsigned proxy requests returned HTTP 400.
- **Reliability** — PostgreSQL exercised stale catalogs, changed publications, missing live inventory and tenant isolation. Offline tests covered timeouts and intent-provider fallback. Browser scenarios covered acknowledgement of revised prices and reconciliation after partial or ambiguous cart writes.
- **Benchmarks** — 21 optimal synthetic solves. P95 was 10.789 ms, 75.937 ms and 766.223 ms for 16, 100 and 500 variants respectively. Each size has seven runs. See [methodology and raw results](evaluation/README.md).
- **Evidence** — [Demo, screenshots and opt-in runner](docs/demo.md). The development demo is ready. Production hosting, persistent sessions, admission controls, monitoring, merchant and privacy onboarding, and publication approval remain required. No production publication was performed.

## September product polish • November 29, 2026

- **Design** — [Assembly design system](docs/design-system.md), original industrial illustration and wordmark, editable grouped brief, focused build comparison and active component workspace, grouped evidence and a live cart review.
- **Development theme** — Updated development theme `163725770854` only. It hosts the new header, footer, native cart styling and licensed WOFF2 fonts. Shopify rejects WOFF2 in app extension assets, so the reusable block defaults to system fonts when its host supplies no tokens. Catalog review found zero product images among 32 mapped variants. The workspace uses category illustrations for those parts.
- **Rendered checks** — Captured the baseline and reviewed two successive live design passes. The final Chromium run checked 1440, 1280, 768, 390 and 320 px. [Final screenshots and asset sizes](docs/demo.md).
- **Commerce** — Signed proxy passed. Three re-optimized builds kept the CPU and excluded the former GPU, with 67 checks each. Live readback confirmed 8/8 quantity increments, one unchanged unrelated item and no duplicate cart write. The selected build remained USD 1,582.
- **Regression** — 12 Shopify cases and 4 mocked Playwright scenarios passed. ESLint, TypeScript, React Router production build and Shopify extension build with Theme Check passed.

## Portfolio validation • December 6, 2026

- README leads with the shopper problem, real storefront captures, live cart outcomes and the latest recorded solver numbers. It distinguishes synthetic catalog benchmarks from Shopify acceptance and unmeasured AI accuracy.
- Hosted CI runs the existing mocked storefront tests on Chromium and WebKit alongside the engine, real PostgreSQL integration, and Shopify checks.
- Local validation passed 82 offline engine, 3 PostgreSQL integration, 12 Shopify unit and 4 mocked browser tests. Production Docker build, Ruff, mypy, ESLint and TypeScript passed.
- Restored the existing demo shell to the replacement development theme and restarted the development tunnel. The real Shopify runner reverified 8/8 cart increments, preservation of the unrelated item and duplicate prevention. The [recorded walkthrough](docs/demo.md#walkthrough) uses the live development store with synthetic inventory and ends at the cart.

## Resume

Run the [live acceptance procedure](docs/demo.md#reproduce-live-acceptance) after meaningful commerce changes. For a production pilot, work through the [deployment requirements](docs/demo.md#production-requirements) with the repository owner.
