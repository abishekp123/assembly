# Shopify development-store demonstration

Assembly generated three independently compatible eight-part configurations on the development theme. The shopper locked the CPU and replaced the GPU. Three re-optimized builds retained the CPU, excluded the previous GPU and passed 67 deterministic checks each.

The selected synthetic build revalidated against live Shopify offers at **USD 1,582**. An independent `cart.js` read found one additional unit of each of the eight expected variants. One pre-existing synthetic item retained its original quantity and line identity. Resubmitting the same build left all quantities unchanged and sent no second Ajax add request. The Shopify cart page displayed nine items. The trial stopped before checkout.

## Reproduce live acceptance

1. Start the engine and PostgreSQL using the [root setup](../README.md#local-development). Set `ASSEMBLY_GATEWAY_TOKEN` to a locally generated secret in the ignored root env file. Set `ASSEMBLY_ALLOW_SYNTHETIC_CATALOG=true` and `ASSEMBLY_SYNTHETIC_SHOP=assembly-demo-ees1knuh.myshopify.com` for this demo only, then start or recreate the engine container so it loads these settings.
2. Start the [Shopify CLI preview](../apps/shopify/README.md#assembly-development-store-preview). Open Assembly inside Shopify Admin to establish its offline merchant session. Add **PC configurator** to the development theme’s home page.
3. Refresh the catalog from the root with `node --env-file=.env apps/shopify/scripts/reconcile-dev.mjs`. A catalog snapshot expires after 30 minutes and is also invalidated by changes.
4. Open the CLI preview. Request a white gaming PC under 1800 USD with 32 GB RAM, Wi-Fi and 1 TB SSD. Review the parsed brief and generate configurations. Lock the first build’s CPU and replace its GPU. Select a new synthetic build and add it to the cart.
5. To automate the same workflow against the real storefront, run:

   ```sh
   node apps/shopify/scripts/live-acceptance.mjs
   ```

   The runner requires Playwright Chromium, uses a fresh browser context, and adds one unrelated synthetic item before recording the cart baseline. It checks the signed proxy, deterministic reports, live prices, all eight quantity increments, the unchanged baseline line and duplicate submission. It writes screenshots and a local report under the ignored `apps/shopify/.shopify/acceptance/` directory. Use the mock suite for failure injection.

## Screenshots

These captures show the actual development storefront and contain deliberately synthetic products.

- [Storefront brief](screenshots/storefront.png)
- [Re-optimized build and locked CPU](screenshots/verified-build.png)
- [Mobile comparison](screenshots/mobile-comparison.png)
- [Verified Assembly cart summary](screenshots/verified-cart-summary.png)
- [Actual Shopify cart with eight build parts and one unrelated part](screenshots/shopify-cart.png)

## Validation and limits

- The offline suite covers deterministic compatibility, solver timeout, and intent-provider failure fallbacks. The PostgreSQL suite covers cross-merchant access, stale catalog state, publication changes and missing live inventory.
- The Shopify suite covers authenticated merchant selection, sparse slot maps, and rejection before engine or Admin calls when App Proxy authentication fails. The live preview exercised the Shopify-signed path, and a direct unsigned request returned HTTP 400.
- Mocked Chromium and WebKit tests exercise keyboard interaction, duplicate submission, changed-price acknowledgement and recovery after partial or ambiguous Ajax responses. The live Chromium run separately verified desktop, a 390 px mobile viewport, keyboard focus on the scrolling comparison, and the real cart.
- The documented hardware profiles cover a constrained single-drive, air-cooled desktop. The manufacturer-sourced CPU and board example still lacks installed BIOS evidence. Cooling, acoustics, custom installations and unmodeled physical interactions require separate evidence. See [rules and profile scope](architecture/compatibility.md).
- Prices are minor units in the shop currency. Live validation is a point-in-time check. Cart recovery uses the same browser tab and checks additions by private line property. Inventory changes, checkout, payment and taxes are separate concerns.
- The [benchmark report](../evaluation/README.md#release-validation-rerun--november-28-2026) measures local model build, solve and verification using repeated synthetic variants.

## Production requirements

The development demo is verified. Public distribution requires approval and production configuration. Provision HTTPS hosting for the Shopify app and private networking for the engine. Configure persistent session storage and PostgreSQL with backups. Establish secret rotation, admission controls, inventory reconciliation, and alerts for webhook, token-refresh and catalog failures. Review privacy workflows, retention, app permissions, and onboarding for each merchant’s theme and catalog. Validate supported markets, checkout behavior and merchant-supplied hardware evidence during an authorized pilot.
