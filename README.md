# Assembly

Everything you need. Everything works together.

Assembly is an open-source Shopify PC configurator that turns a shopper’s requirements into compatible builds from one merchant’s catalog. The development-store demo has verified configuration, component replacement and eight-line Shopify cart addition.

Start with the [development-store demo](docs/demo.md), [storefront design system](docs/design-system.md), [architecture](docs/architecture/overview.md), [product requirements](PRD.md) or [milestone ledger](docs/SESSION.md).

## Repository history

Following repository migration and loss of access to the original private repository, the individual author and committer dates of the 28 migrated commits were reconstructed. The May 13 to September 30, 2026 dates represent an approximate migration timeline.

## Local development

Install Docker with Compose. From this repository, generate a local password once and start PostgreSQL and the engine. Keep the ignored .env file private.

```sh
(umask 077; set -C; echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)" > .env)
docker compose up --build -d --wait engine
curl -fsS http://127.0.0.1:8100/health/live
curl -fsS http://127.0.0.1:8100/health/ready
```

Compose applies Alembic migrations before starting the engine. Change ENGINE_PORT in .env if 8100 is occupied. A 503 from readiness indicates the expected schema is unavailable. Inspect `docker compose logs migrate engine db`. Stop with `docker compose down` to retain local data.

## Checks

```sh
docker build --target checks -t assembly-engine-checks services/engine
docker run --rm --network none assembly-engine-checks sh scripts/check.sh
docker compose run --rm --build integration
docker build -t assembly-shopify apps/shopify
```

The engine check runs Ruff, strict mypy and offline Pytest. The integration profile exercises a real migrated PostgreSQL database. The app image installs from the npm lockfile, generates Prisma types and checks ESLint, TypeScript and the React Router production build. See [Shopify setup](apps/shopify/README.md) for an authenticated preview.

Engine runtime and development dependencies are resolved in services/engine/uv.lock for Python 3.12. Shopify uses Node 22.12+ and a project-local Shopify CLI. The [API reference](docs/api/engine.md) and [security assumptions](SECURITY.md) describe the current local boundary.

## Evaluate a build offline

```sh
docker run --rm -i --network none assembly-engine-checks python -m assembly.compatibility < datasets/fixtures/desktop-synthetic.json
```

The synthetic desktop exercises all eight slots. To inspect a real hardware example, substitute `manufacturer-platform.json`. It intentionally returns exit 1 with matching socket, chipset and family, unresolved BIOS, and a missing memory kit. Read the [rule specification](docs/architecture/compatibility.md) and [fixture provenance](datasets/README.md) before interpreting a passing result.

## Search a catalog

```sh
python3 -c 'import json,sys; d=json.load(sys.stdin); d["catalog"]=d.pop("parts"); print(json.dumps(d))' < datasets/fixtures/desktop-synthetic.json | docker run --rm -i --network none assembly-engine-checks python -m assembly.optimization
docker run --rm --network none assembly-engine-checks python -m benchmarks.solver
```

CP-SAT enforces one selection per required category, availability, budget, locks, owned parts and hard compatibility restrictions. Its price and preference objectives use integers. Every assignment is independently checked before release. The [formulation](docs/architecture/optimization.md) explains the search statuses and scope.

### Measured solver latency

| Synthetic variants | Runs | Median | P95 |
| ---: | ---: | ---: | ---: |
| 16 | 7 | 1.701 ms | 5.838 ms |
| 100 | 7 | 22.945 ms | 23.266 ms |
| 500 | 7 | 505.361 ms | 550.401 ms |

These local timings cover model construction, solve and result validation. All 21 runs proved optimal for their input. The seven 16-variant runs matched exhaustive search. At seven runs, nearest-rank P95 and P99 are both the sample maximum. The fixture has substantial repeated hardware and excludes Shopify/network latency. [Methodology and raw results](evaluation/README.md)

## Interpret requirements

```sh
echo 'Build a gaming PC under $1,800 CAD with 32 GB RAM' | docker run --rm -i --network none assembly-engine-checks python -m assembly.intent
```

The offline parser marks every interpretation for review. A shopper can adjust mandatory fields in the structured requirements input before optimization. The engine exposes the same core operations at `/docs` for local testing. Use [engine API contracts](docs/api/engine.md) for curl or other clients.

The OpenAI adapter requests a strict JSON schema and rejects malformed, incomplete, refused or unsupported output. Live calls are explicitly opt-in. To run one, pass `--live` to the intent CLI and supply `OPENAI_API_KEY` and a Structured Outputs-capable `ASSEMBLY_OPENAI_MODEL` to that process with network access. Set optional `ASSEMBLY_INPUT_RATE` and `ASSEMBLY_OUTPUT_RATE` in micro-USD per million tokens to estimate cost. Rates are operator inputs and the estimate excludes caching discounts. A timeout may have incurred unknown usage. Received usage is retained for failed validation. Normal HTTP and automated tests run offline. [Structured Outputs contract](https://developers.openai.com/api/docs/guides/structured-outputs)

### Reproduce the linked development-store configuration

The designated demo store uses USD. In its local ignored .env, enable ASSEMBLY_ALLOW_SYNTHETIC_CATALOG and set ASSEMBLY_SYNTHETIC_SHOP to the exact dev shop domain. Start Compose and use the official CLI with an authorized session. From the repository root, reconcile and validate with the existing Node dependencies in apps/shopify (Node 22.18+).

```sh
node --env-file=.env apps/shopify/scripts/reconcile-dev.mjs
node --env-file=.env apps/shopify/scripts/verify-dev.mjs
```

The operator command uses the same variant reader and publication gateway as the embedded merchant application. [Recorded development-store configurations](evaluation/reports/development-store-configuration.json) include three independently verified synthetic desktops and a separately unresolved manufacturer BIOS case.

For the end-to-end shopper workflow, follow the [live acceptance procedure](docs/demo.md#reproduce-live-acceptance).

## Release status

Developer demonstration verified on Shopify using synthetic inventory. Before public deployment, configure production hosting, persistent session storage, admission controls, reconciliation and operational monitoring. Complete the privacy and onboarding review described in the [release notes](docs/demo.md#production-requirements).
