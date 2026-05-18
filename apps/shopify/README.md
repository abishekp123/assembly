# Assembly embedded app

This directory derives from Shopify's MIT-licensed React Router template at commit `81eb98b6ca095eb0b92657f6007939a418f61955`. The framework handles merchant authentication and sessions. The authenticated home displays the shop identity. The template's sample product writes and price event have been removed. The configured API version is 2026-10.

For local checks, run the app image build in the root README. For an authorized development store, run `npm ci`, `npm run config:link` then `npm run dev` in a development container with browser authentication and tunnel access. Select the intended development app and store in the CLI. Review the resulting app configuration before committing. CLI supplies credentials and a tunnel URL. Verify the home shows the intended shop. Local session data is stored in an ignored SQLite database.

[Upstream template](https://github.com/Shopify/shopify-app-template-react-router/tree/81eb98b6ca095eb0b92657f6007939a418f61955) · [Development store setup](https://shopify.dev/docs/apps/build/dev-dashboard/development-stores) · [Lifecycle topics](https://shopify.dev/docs/api/admin-graphql/2026-10/enums/WebhookSubscriptionTopic)
