# Initial solver evaluation

Run `python -m benchmarks.solver` inside the engine checks image. The default command evaluates 16, 100 and 500 synthetic variants for each of seven seeds beginning at 731. Input generation, the greedy baseline, bounded random compatible sampling and exhaustive enumeration are outside the CP-SAT timer. The timer includes constructing constraints, solving and validating the selected build. Each solve gets one worker, a 10-second budget and the lowest-price objective.

The generator repeats the eight-category fixture, varies prices, and varies length and design load on additional GPUs. The greedy baseline selects the cheapest individual part in each category and records a null price if validation fails. The random baseline takes the first compatible draw from up to 100 attempts. Up to 16 variants, an independent exhaustive loop also records the optimal feasible cost. The raw JSON contains every seed, status, price and time. It records Python and OR-Tools versions and the container platform.

Measurements were taken on an Apple M3 running Docker Desktop Linux aarch64 with 8 logical CPUs and 8,319,705,088 bytes available to Docker. No CPU affinity was imposed. Runs shared one interpreter without a separate warmup. Percentiles are empirical order statistics. Timing variance, additional layout rules and catalog diversity limit extrapolation. Catalogs above 512 variants, store synchronization and end-to-end network latency remain unevaluated. [Measured JSON](reports/solver-local.json)

## Release validation rerun • November 28, 2026

The same command ran in the Docker checks image during local release validation. All 21 solves were optimal. The seven 16-variant instances again matched exhaustive search.

| Synthetic variants | Runs | Median | P95 |
| ---: | ---: | ---: | ---: |
| 16 | 7 | 2.299 ms | 10.789 ms |
| 100 | 7 | 25.725 ms | 75.937 ms |
| 500 | 7 | 561.435 ms | 766.223 ms |

These are build, solve and verification measurements from a local container while other release checks were running. With seven runs per size, empirical P95 is the maximum. The repeated synthetic fixture, scheduling variance and excluded storefront network time limit comparisons with production merchants. [Release rerun raw results](reports/solver-release-local.json)
