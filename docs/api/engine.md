# Private engine HTTP contract

| Method and path | Success | Dependency failure |
| --- | --- | --- |
| GET /health/live | 200, status `ok` | Independent of database |
| GET /health/ready | 200, status `ready` | 503, status `unavailable` |

Both return a JSON object with one string field named `status`. Readiness verifies the connected database is at the expected Alembic revision. Liveness only indicates that the service can respond. Interactive local OpenAPI documentation is served at `/docs`.

## Stateless configuration endpoints

| POST path | JSON body | Response |
| --- | --- | --- |
| /v1/intent | A text field of 1–2000 characters | A draft marked for review, source, clarifications and unsupported requirements. HTTP always uses the offline parser. |
| /v1/verify | A named profile, structured requirements and the selected parts | Independent rule report with total in minor units. |
| /v1/optimize | A profile, confirmed requirements, catalog, optional strategy, preferences, time budget and result limit | Search termination and individually validated ranked solutions. |

Consult the running engine at /docs for the complete request forms and /openapi.json for machine-readable contracts. Structured requirements can be filled directly without invoking a provider. The HTTP request limit is 4 MiB, including chunked bodies. Oversized requests return 413. Malformed input returns 422 with field locations and error codes. A valid infeasible query returns 200 with a solver outcome.

These are local, stateless engineering endpoints. The caller supplies the snapshot. The authenticated Shopify App Proxy and tenant gateway supply merchant context for storefront configuration and cart verification.

Shop-scoped configuration and cart verification return 409 when a snapshot is dirty, over 30 minutes old or contains fixtures no longer permitted for that shop. Reconcile before retrying. The engine exposes strict-model search status independently of unresolved evidence for explicitly locked parts. The latter appears in verification_gaps. Shop-level publication eligibility is read from the Online Store publication in Shopify Admin.

The storefront sends the configure response timestamp as `expected_catalog_updated_at` with its cart validation request. A different publication requires the shopper to generate a new build. Cart validation reads current Shopify offers and compares their prices with `expected_prices`. The shopper must confirm a revised subtotal before retrying.
