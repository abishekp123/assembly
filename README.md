# Assembly

[![Assembly checks](https://github.com/abishekp123/assembly/actions/workflows/ci.yml/badge.svg?branch=master&event=push)](https://github.com/abishekp123/assembly/actions/workflows/ci.yml?query=branch%3Amaster)

Picking PC parts means checking fit, firmware, power and stock against one budget. **Assembly turns a shopper’s requirements into verified builds from one Shopify merchant’s catalog.** Shoppers can compare up to three builds, then lock or replace parts before adding a complete build to Shopify’s native cart.

**Verified on Shopify:** eight of eight expected variants added at quantity one, an unrelated cart line preserved, and no duplicate write on retry. Re-optimization kept the CPU lock and replaced the GPU, with 67 deterministic checks per resulting build. The demonstration uses synthetic hardware inventory.

[Watch the 49-second live walkthrough (WebM)](https://raw.githubusercontent.com/abishekp123/assembly/master/docs/media/assembly-walkthrough.webm) · [Try the offline quickstart](#offline-quickstart) · [Portfolio notes](docs/portfolio.md)

![Assembly's build brief in the Shopify development storefront](docs/screenshots/storefront.png)
![Assembly cart review with eight synthetic components and verified prices](docs/screenshots/verified-cart-summary.png)

[Component workspace](docs/screenshots/verified-build.png) · [Mobile storefront](docs/screenshots/mobile-storefront.png) · [Native Shopify cart](docs/screenshots/shopify-cart.png)

## How it works

```mermaid
flowchart LR
    Shopper --> Theme[Shopify theme extension]
    Theme --> Proxy[Signed App Proxy]
    Proxy --> App[React Router gateway]
    App --> Admin[Shopify Admin GraphQL]
    App --> Engine[FastAPI engine]
    Engine --> DB[(PostgreSQL catalog)]
    Engine --> Solve[CP-SAT search]
    Solve --> Verify[Independent compatibility checks]
    Theme --> Cart[Shopify Ajax cart]
```

- **Model and solve.** OR-Tools CP-SAT enforces budget, availability, compatibility and locked parts across eight categories. A separate deterministic verifier checks each candidate. Missing mandatory evidence stays unknown, including installed BIOS for the manufacturer fixture. Prices use integer minor units.
- **Validate at cart time.** A signed App Proxy binds the session to the merchant. The TypeScript gateway re-reads live Shopify offers and runs compatibility again. The Liquid and JavaScript storefront reads the cart back to verify quantities and recover from an interrupted or ambiguous add.
- **Keep intent reviewable.** The Python API produces a structured brief for the shopper to review. The walkthrough uses the deterministic parser. Accuracy of the optional OpenAI extractor remains unmeasured.

**Stack:** Shopify Theme App Extensions, React Router and TypeScript, FastAPI and Python, PostgreSQL and Alembic, Google OR-Tools CP-SAT, Docker, Vitest, Playwright and GitHub Actions. [Architecture](docs/architecture/overview.md) · [Compatibility model](docs/architecture/compatibility.md) · [Security boundaries](SECURITY.md)

## Measured results

| Evaluation | Verified result |
| --- | --- |
| Live Shopify development store | 32 mapped variants, 8/8 cart increments, unrelated line preserved, duplicate retry issued no second add |
| Deterministic verification | Three re-optimized configurations retained the CPU lock, excluded the prior GPU and passed 67 checks each |
| Reproducible solver evaluation | 21 optimal runs, including seven 16-variant cases that matched exhaustive search |

Latest recorded Docker benchmark on repeated synthetic catalogs. The timer includes model construction, solving and independent verification. Each size has seven runs, so p95 is the sample maximum. Storefront and network latency are outside the timer.

| Synthetic variants | Median | P95 |
| ---: | ---: | ---: |
| 16 | 2.299 ms | 10.789 ms |
| 100 | 25.725 ms | 75.937 ms |
| 500 | 561.435 ms | 766.223 ms |

[Benchmark method and raw results](evaluation/README.md#release-validation-rerun--november-28-2026) · [Live acceptance procedure](docs/demo.md#reproduce-live-acceptance)

## Offline quickstart

With Docker, verify an eight-part fixture in a container with networking disabled. The check needs no Shopify account or API key once the image is built.

```sh
docker build --target checks -t assembly-engine-checks services/engine
docker run --rm -i --network none assembly-engine-checks \
  python -m assembly.compatibility < datasets/fixtures/desktop-synthetic.json
```

The fixture returns a compatible report with 58 checks. Run the seeded evaluation with `docker run --rm --network none assembly-engine-checks python -m benchmarks.solver`. [Fixture provenance](datasets/README.md) · [Engine API](docs/api/engine.md)

## Local development

Use Docker with Compose. In a fresh checkout, generate a local database password in the ignored `.env` file. Keep the existing value when reusing a database volume.

```sh
if [ ! -e .env ]; then
  (umask 077; set -C; printf 'POSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 24)" > .env)
fi
docker compose up --build -d --wait engine
curl -fsS http://127.0.0.1:8100/health/ready
```

Compose applies the Alembic migrations. The engine serves OpenAPI at `http://127.0.0.1:8100/docs`. Change `ENGINE_PORT` in `.env` if needed. Stop with `docker compose down` to retain data. For an authorized Shopify preview, follow the [app setup](apps/shopify/README.md#assembly-development-store-preview) and [demo procedure](docs/demo.md).

## Checks

From the repository root after building the checks image above:

```sh
docker run --rm --network none assembly-engine-checks sh scripts/check.sh
docker compose run --rm --build integration
docker build -t assembly-shopify apps/shopify
```

These run Ruff, strict mypy, offline engine tests, real PostgreSQL integration tests, and Shopify lint, TypeScript, Vitest and production builds. To run the mocked storefront suite locally with Node 22.18+:

```sh
cd apps/shopify
npm ci
npx playwright-core install chromium webkit
node --test tests/storefront.browser.mjs
```

GitHub Actions runs the same mocked suite in Chromium and WebKit on Linux. The real Shopify acceptance runner is opt-in. [Tests and demo limitations](docs/demo.md#validation-and-limits)

## Repository history

Following repository migration and loss of access to the original private repository, the individual author and committer dates of the 28 migrated commits were reconstructed. The May 13 to September 30, 2026 dates represent an approximate migration timeline.
