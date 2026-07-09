# Assembly progress

The May–September labels organize milestones. Git records actual implementation dates.

| Milestone | Current state |
| --- | --- |
| May — foundation | Official Shopify app, FastAPI, PostgreSQL and CI. |
| June — engineering | Two compatibility profiles, independently validated CP-SAT search and bounded exhaustive comparisons. |
| July — commerce infrastructure | Intent, authenticated catalog gateway, webhook invalidation, overrides and transaction-safe publication. SQLAlchemy timestamp regression fixed and verified on PostgreSQL. |
| August — storefront | App Proxy routes exist. Live storefront and complete-cart validation pending. |
| September — release | Broader reliability and release work pending. |

## Validation checkpoint

Starting remote revision `4210dc8` failed the PostgreSQL job in [Actions](https://github.com/abishekp123/assembly/actions/runs/45735401905). Its predecessor `12357bf` passed. The timestamp fix passed 82 offline tests and 3 PostgreSQL tests on schema 0003. Both HTTP health probes passed. Ruff, strict mypy, ESLint, TypeScript, all 6 Shopify tests and the production build passed locally. Database password and gateway token were rotated without removing the volume.

## Resume

Run `git log -1 --oneline`, `gh run list --limit 3` and `docker compose up --build -d --wait engine`. Next validate the seed target and reconcile the designated development store. Live counts, a verified eight-part result and observed cart quantities are pending.

## Live catalog • July

Persistence checkpoint f0491fc passed hosted CI. The development store contains 33 one-variant test products. Independent reconciliation read 32 mapped, 1 unmapped, 0 rejected, including 30 synthetic and 2 sourced. The second seed pass reported 33 unchanged. Three 8-part synthetic configurations passed all 58 checks using real USD offers. Cheapest returned white-preference result: USD 1,242. The two locked manufacturer components returned unresolved firmware. See evaluation/reports/development-store-configuration.json. Run the two README development-store commands to refresh the snapshot and repeat the validation. Next milestone: the August theme app block and signed App Proxy storefront journey.
