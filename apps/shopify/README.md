# Assembly embedded app

This directory derives from Shopify's MIT-licensed React Router template at commit `81eb98b6ca095eb0b92657f6007939a418f61955`. The framework handles merchant authentication and sessions. The authenticated home displays the shop identity. The template's sample product writes and price event have been removed. The configured API version is 2026-10.

For local checks, run the app image build in the root README. For an authorized development store, run `npm ci`, `npm run config:link` then `npm run dev` in a development container with browser authentication and tunnel access. Select the intended development app and store in the CLI. Review the resulting app configuration before committing. CLI supplies credentials and a tunnel URL. Verify the home shows the intended shop. Local session data is stored in an ignored SQLite database.

[Upstream template](https://github.com/Shopify/shopify-app-template-react-router/tree/81eb98b6ca095eb0b92657f6007939a418f61955) · [Development store setup](https://shopify.dev/docs/apps/build/dev-dashboard/development-stores) · [Lifecycle topics](https://shopify.dev/docs/api/admin-graphql/2026-10/enums/WebhookSubscriptionTopic)

## Assembly development store preview

Start the engine from the repository root with `docker compose up --build -d --wait engine`.
Set `SHOPIFY_FLAG_STORE_PASSWORD` in the ignored `apps/shopify/.env` to match the development storefront's Password protection setting. From `apps/shopify`, start the linked app without printing its environment.

```sh
ASSEMBLY_ENGINE_URL=http://127.0.0.1:8100 \
  node --env-file=../../.env --env-file=.env ./node_modules/@shopify/cli/bin/run.js \
  app dev --store assembly-demo-ees1knuh.myshopify.com
```

After the CLI reports the development preview is ready, open the embedded app in that development store’s Shopify Admin to initialize its offline merchant session. If the CLI reports an unexpected extension directory, check for a nested ignored `.shopify` cache. Move that cache outside the extension and restart the preview.

Use the CLI theme-editor link in Chrome. If the configurator is absent, add **PC configurator** from the app blocks in a section that supports apps. Save the development preview theme and use its storefront preview link. Refresh stale catalog data with the repository root reconciliation command. [Shopify theme extension preview](https://shopify.dev/docs/apps/build/online-store/theme-app-extensions/build#step-2-preview-your-theme-app-extension)

Run the mocked Playwright tests from the repository root with `node --test apps/shopify/tests/storefront.browser.mjs`. They use the installed Playwright Chromium and WebKit binaries. On a fresh machine, install the browsers from `apps/shopify` using `npx playwright-core install chromium webkit`. For the extension bundle and Theme Check, run `npm run shopify -- app build` from `apps/shopify`.

With the development preview serving the PC configurator block and a fresh catalog, run `node apps/shopify/scripts/live-acceptance.mjs` from the repository root. It uses a new Chromium context and adds synthetic items to its isolated Shopify cart. The default preview is `http://127.0.0.1:9293`. If the CLI uses another local port, set `ASSEMBLY_PREVIEW_URL` to the printed loopback URL. The runner writes screenshots and variant-level readback evidence to the ignored `apps/shopify/.shopify/acceptance/` directory. See the [demo and deployment notes](../../docs/demo.md).
