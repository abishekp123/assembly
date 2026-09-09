# Security and operational boundary

The engine is a private development service. Bind it to loopback for local inspection. The health routes expose status only. The Shopify gateway derives merchant identity from Shopify’s verified App Proxy request and an offline merchant session. The engine accepts the gateway’s authenticated identity and scopes catalog reads by shop. Production ingress still needs admission controls before connecting a public storefront.

Shopify tokens stay server-side in the framework session store. Treat that database and backups as credentials. Use a private development store for OAuth. Local account linking creates instance-specific configuration. Keep private environment values outside Git.

Treat descriptions, AI output and webhook payloads as untrusted. Validate schema and source, verify signatures through the Shopify SDK and independently verify selected items. Never rely on shopper-supplied merchant identifiers for access control. Production deployment requires reviewing privacy webhook operations, retention and deletion policy, reconciliation, secret rotation and tenant isolation.

The public App Proxy authenticates Shopify’s request and the merchant context. The shopper may be anonymous. Production should enforce per-merchant and origin limits for solver and intent traffic. Keep session and catalog storage persistent, restrict access to the engine, and monitor offline-token refresh and webhook failures. Cart revalidation and Ajax writes are separate operations. Recovery checks the current cart before writing missing lines. Concurrent writes and stock changes remain possible.

Report suspected vulnerabilities privately to the repository owner with the affected revision. Exclude real access tokens and customer data.
