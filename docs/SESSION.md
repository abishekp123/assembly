# Engineering ledger

| Milestone | Acceptance gate | Progress |
| --- | --- | --- |
| 0 • Foundation | Local engine, database, official embedded app, checks and CI configuration | Passed locally, remote CI pending |
| 1 • Hardware data and compatibility | Evidence-backed rules across eight categories with unknown-data coverage | Pending |
| 2 • Optimization | Independently verified CP-SAT results match bounded exhaustive enumeration | Pending |
| 3 • Intent | Structured extraction, clarification, evaluation and offline form | Pending |
| 4 • Shopify | Tenant isolation, synchronized variants, reconciliation and verified webhooks | Pending |
| 5 • Storefront | Accessible configuration, comparison, replacement and cart recovery | Pending |
| 6 • Evaluation | Reproducible correctness, failure and performance measurements | Pending |
| 7 • Release | Clean setup, storefront demo and deployment review | Pending |

Milestones record real implementation order. No remote is configured. See the commit log for genuine implementation dates.

## Foundation validation

PostgreSQL 17 and FastAPI started through Compose. Alembic upgrade was repeatable. Both probes returned HTTP 200, the offline run passed two tests, and the real database profile passed one. Ruff and strict mypy passed. The official Shopify scaffold passed npm ci, Prisma generation, ESLint, TypeScript and production bundling. An isolated launch using dummy local app settings returned its HTTP 200 login page. Authenticated installation requires a linked development app and store.

Shopify CLI 5.1.0 is available inside the app environment. The Codex marketplace did not list the toolkit plugin. Installed the official standalone skill from Shopify commit 0388268a61051d1e8400996a58b0e3590c1e1500. Used its documentation search, validated the app home components and checked both lifecycle topics against its 2026-10 Admin schema. The GitHub Actions workflow has local equivalents. No hosted workflow run is available.
