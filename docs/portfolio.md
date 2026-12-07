# Assembly portfolio notes

[Live walkthrough](https://raw.githubusercontent.com/abishekp123/assembly/master/docs/media/assembly-walkthrough.webm) · [Architecture](architecture/overview.md) · [Demo evidence](demo.md) · [Reproducible benchmarks](../evaluation/README.md)

## Resume bullets

- Built a Shopify PC configurator spanning a Liquid theme extension, signed App Proxy and FastAPI engine. Synced 32 mapped variants and verified 8/8 expected cart quantity increments, preservation of an unrelated item, and a duplicate retry with no second add.
- Modeled budget, availability, hardware compatibility and locked parts with OR-Tools CP-SAT. Independently verified each result. In 21 seeded synthetic runs, every solve was optimal and all seven bounded cases agreed with exhaustive search.
- Added an offline Chromium and WebKit regression job alongside Shopify unit and build checks and real PostgreSQL integration tests. Browser scenarios cover keyboard interaction, stale offers, price acknowledgement and recovery after interrupted cart adds.

## Interview talking points

| Prompt | Discuss |
| --- | --- |
| Why CP-SAT and a separate verifier? | Search needs a tractable candidate model. A deterministic verifier keeps the shopper-visible claim tied to modeled checks. Compare with exhaustive search on small instances and keep solver timeout distinct from infeasibility. |
| How does a hardware fact become trustworthy? | Technical assertions carry provenance and stay separate from price and stock. Missing installed BIOS leaves the manufacturer fixture unresolved. Synthetic fixtures exercise rules across all eight slots. |
| Where does the Shopify trust boundary sit? | Verify the signed proxy and offline session, derive the shop server-side, then isolate snapshots by tenant. Before writing the Ajax cart, read live offers and validate the whole build again. |
| What if Shopify adds some items and the response is lost? | Compare the cart against a baseline and the build’s line metadata before retrying missing quantities. Preserve unrelated rows. The checkout race remains a platform boundary. |
| What do the metrics establish? | The benchmark measures model build, solve and verification on repeated synthetic variants. The separate live trial verifies Shopify behavior. AI extraction accuracy remains unmeasured. |

Use the walkthrough to introduce the shopper problem. Open the solver and cart readback tests when explaining the engineering decisions.
