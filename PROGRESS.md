# Assembly progress

The May–September labels organize milestones. Git records actual implementation dates.

| Milestone | Current state |
| --- | --- |
| May — foundation | Official Shopify app, FastAPI, PostgreSQL and CI. |
| June — engineering | Two compatibility profiles, independently validated CP-SAT search and bounded exhaustive comparisons. |
| July — commerce infrastructure | Structured intent, authenticated catalog gateway, webhook invalidation, overrides and transaction-safe publication. |
| August — storefront | Shopper workflow and cart verification implemented. Shopify Admin reads and solver work verified. The storefront and cart acceptance gate is pending. |
| September — release | Four targeted mocked browser tests pass. Live browser testing and broader reliability and release work await the August gate. |

## Validation checkpoint • November 26, 2026

Implementation checkpoints on `master` are `1cbd179` (server cart validation), `d167243` (storefront workflow and cart recovery), and `59adc43` (catalog change detection). Hosted engine and Shopify checks passed for the V7 checkpoint `805046d`. [Actions run 45929751419](https://github.com/abishekp123/assembly/actions/runs/45929751419)

- **Local checks** — 82 offline engine tests, 3 PostgreSQL integration tests, 6 Shopify tests and 4 mocked Playwright scenarios passed. Ruff, strict mypy, ESLint, TypeScript, the Docker production app build, Shopify extension build and Theme Check passed. Engine liveness and readiness returned HTTP 200.
- **Shopify catalog and solver** — Reconciled the designated store without reseeding. The current USD snapshot has 32 mapped variants (30 synthetic), 1 unmapped and 0 rejected. Three baseline 8-part solutions passed 58 checks each at USD 1,242, 1,257 and 1,282. The manufacturer pair remained unresolved on installed BIOS. The offline intent parser interpreted a USD brief through the tenant API. Three re-optimized builds kept the same locked CPU, excluded the original GPU and passed 67 checks each.
- **Cart** — The Shopify Admin live-offer reader and engine validated 8 exact variants at USD 1,582 with requested quantity 1 each. This used a tenant API call and Shopify Admin reads. The actual Shopify storefront cart and signed App Proxy remain unverified. Cart revalidation also rejects builds generated before a catalog republication. Mocked browser tests exercised price acknowledgement, stale inventory, rapid duplicate clicks, a partial Ajax failure, a lost response and preservation of existing items.
- **Preview blocker** — Shopify CLI confirmed the Assembly org, app and `assembly-demo-ees1knuh.myshopify.com` identity, then rejected the configured storefront password. Theme block rendering, signed proxy requests and authentic storefront/cart screenshots await preview access.
- **Known limits** — Browser recovery uses a private line property and readback in the shopper’s tab. Shopify Ajax writes have no transaction with live validation, so changes between validation and add can require cart review. The preview compares store and cart currency and stops on a mismatch. Inventory can change before checkout.

## Live acceptance retry • November 28, 2026

Shopify CLI again identified the Assembly dev store and rejected the storefront password before starting the preview. The documented two-file Node launcher loaded the same nonempty value as the ignored app env file, without surrounding whitespace or line breaks. An isolated session also submitted the configured value to Shopify’s storefront password form with its session and form token. The store stayed behind the gate. The engine and PostgreSQL were healthy. The theme block, signed proxy, real cart (0/8 verified) and screenshots still await preview access.

## Resume

1. Check **Password protection** in [Online Store preferences](https://admin.shopify.com/store/assembly-demo-ees1knuh/online_store/preferences). Confirm the saved password unlocks the [development storefront](https://assembly-demo-ees1knuh.myshopify.com/password) in a fresh browser session. Update `SHOPIFY_FLAG_STORE_PASSWORD` in the ignored `apps/shopify/.env` locally if needed. Keep the password out of chat and logs.
2. Run `docker compose up --build -d --wait engine` from the repo root. In `apps/shopify`, run the preview command in [Shopify setup](apps/shopify/README.md#assembly-development-store-preview). Open the CLI theme-editor link in Chrome. If needed, add the **PC configurator** app block to an app-compatible section and save the development preview theme.
3. If needed, run `node --env-file=.env apps/shopify/scripts/reconcile-dev.mjs` from the repo root to refresh the 30-minute catalog. Load the preview and check the signed App Proxy summary, intent and configure paths. Generate and compare USD builds, lock the CPU, replace the GPU, and verify the locked variant survived.
4. Select a synthetic build and add it. Independently read the locale-aware `cart.js` in the same browser session and compare the eight expected variant IDs and quantity increments with the pre-add baseline. Verify unrelated lines and confirm the cart link. Capture sanitized screenshots and results. Stop before checkout.
5. After the live gate passes, continue September browser and release work.
