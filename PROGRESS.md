# Assembly progress

The May–September labels organize milestones. Git records actual implementation dates.

| Milestone | Current state |
| --- | --- |
| May — foundation | Official Shopify app, FastAPI, PostgreSQL and CI. |
| June — engineering | Two compatibility profiles, independently validated CP-SAT search and bounded exhaustive comparisons. |
| July — commerce infrastructure | Intent, authenticated catalog gateway, webhook invalidation, overrides and transaction-safe publication. SQLAlchemy timestamp regression fixed and verified on PostgreSQL. |
| August — storefront | Theme app extension implemented with stepped shopper workflow, component locking/replacement, comparison table, and Shopify cart integration. |
| September — release | Broader reliability and release work pending. |

## Validation checkpoint

Latest commit `42798e2` (master). All 85 engine tests pass (82 offline + 3 PostgreSQL). All 6 Shopify tests pass. ESLint, TypeScript, and production build pass. The theme app extension now implements:

- **Step 1 — Describe your build**: Natural language input with example prompts, structured form as alternative
- **Step 2 — Review requirements**: Budget, intended use, minimum memory/storage, Wi-Fi, preferred/excluded manufacturers, color preference, clarification notes
- **Step 3 — Compare configurations**: Up to 3 verified alternatives with product images, component categories, individual prices, total price, remaining budget, compatibility verification status, evidence disclosures, side-by-side comparison table
- **Step 4 — Add to cart**: Order summary with verified cart action using Shopify Ajax API, cart quantity verification

**Component locking & replacement**: Users can lock preferred components in any configuration; solver re-optimizes remaining parts; locked components persist across re-optimization; comparison table shows locked state.

**Cart integration**: Extracts numeric variant IDs from Shopify GIDs; adds items via `/cart/add.js`; verifies cart contents via `/cart.js`; navigates to `/cart` on success.

## Resume

Run `git log -1 --oneline`, `gh run list --limit 3` and `docker compose up --build -d --wait engine`. Next: validate the storefront preview against the live development store (requires correct storefront password), reconcile the catalog, and verify end-to-end eight-component cart addition.

## Live catalog • July

Persistence checkpoint f0491fc passed hosted CI. The development store contains 33 one-variant test products. Independent reconciliation read 32 mapped, 1 unmapped, 0 rejected, including 30 synthetic and 2 sourced. The second seed pass reported 33 unchanged. Three 8-part synthetic configurations passed all 58 checks using real USD offers. Cheapest returned white-preference result: USD 1,242. The two locked manufacturer components returned unresolved firmware. See evaluation/reports/development-store-configuration.json. Run the two README development-store commands to refresh the snapshot and repeat the validation. Next milestone: live storefront preview and cart validation.
