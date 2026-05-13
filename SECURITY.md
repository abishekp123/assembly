# Security and operational boundary

The engine is a private development service. Bind it to loopback for local inspection. The health routes expose status only. A production gateway must bind authenticated shop identity to each request and enforce admission controls before connecting a public storefront.

Shopify tokens stay server-side in the framework session store. Treat that database and backups as credentials. Use a private development store for OAuth. Local account linking creates instance-specific configuration. Keep private environment values outside Git.

Treat descriptions, AI output and webhook payloads as untrusted. Validate schema and source, verify signatures through the Shopify SDK and independently verify selected items. Never rely on shopper-supplied merchant identifiers for access control. Production deployment requires privacy handlers, retention policy, reconciliation, secret rotation and a reviewed tenant-isolation model.

Report suspected vulnerabilities privately to the repository owner with the affected revision. Exclude real access tokens and customer data.
