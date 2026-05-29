# Bounded PC configuration search

For each eligible variant i, create a Boolean xᵢ. Require the sum per profile category to equal one. Remove candidates failing owned/locked IDs, merchant, currency, availability, exclusions, required attributes or unresolved unary rules. Incompatible and unresolved pairs give xᵢ + xⱼ ≤ 1. Pair checks reuse domain comparisons. The final validator evaluates the selected build from its facts without consulting any solver variables.

The model separately encodes connector balance and power. For each connector type total PSU supply must cover total board and GPU demand. Enforce 100 × PSU continuous watts ≥ (100 + headroom percent) × (CPU design load + GPU design load + platform allowance). Bound total selected purchase cost by the requested budget. Owned items have zero purchase cost.

The lowest-price strategy minimizes integer minor units. The preference strategy first maximizes the count of explicitly preferred IDs, then minimizes cost. One preferred selection is weighted at 8 × 10¹² + 1 minor units, greater than the maximum eight-item price difference allowed by the input schema. Neither strategy infers performance or upgradeability scores. Additional solutions exclude the previous selection via a no-good cut.

A single worker, a fixed seed, a locked dependency set and sorted IDs improve repeatability. Identical-objective solutions can vary across solver versions and time budgets. Each result records its own proof status. The final search status describes the last search, so exhaustion after a valid answer can coexist with an earlier optimal configuration. A time limit can end with an incumbent or without one. Infeasibility concerns the modeled catalog with required evidence and the active exclusions.

At most 512 input variants and three returned configurations are supported in this version. Pair preparation scales quadratically. Whole-build exhaustive enumeration caps its Cartesian product at 50,000. It uses the evaluator and an ordinary tuple sort, independently of CP-SAT constraints and objective coefficients.
