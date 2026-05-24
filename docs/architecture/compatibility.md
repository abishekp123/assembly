# PC ruleset pc-1

The input is a strict versioned record per part with an independently replaceable merchant offer. The discriminated specification type defines its slot. A part has a stable internal ID, manufacturer, exact model and one or more dated evidence records. A technical source can be manufacturer documentation, a merchant observation or a labeled test fixture. Null means unresolved. An empty inventory or support list means a documented absence. Catalog normalization must supply consistent identifiers and complete lists before using closed-world comparisons.

The platform profile covers one CPU, board and kit. The desktop air profile adds one GPU, drive, PSU, case and tower air cooler. Reports apply only to the declared profile and modeled facts. They cannot certify every physical interaction, a real purchase, firmware flash procedures, overclocking, acoustics or thermal performance.

| Stable code family | Decision |
| --- | --- |
| slot, locked, owned, allowed | Each required slot must be filled. Enforce exact selected IDs, owned items and exclusions. |
| offer | Purchased items require a matching shop and currency, a known nonnegative price and confirmed availability at the snapshot. Owned items cost zero. |
| cpu | Match socket, chipset and CPU family. Require an exact documented qualification for the processor manufacturer/model and the installed board firmware. An unlisted version is unknown. |
| memory | Check generation at both CPU and board, module type, slot count and kit capacity against each limit. |
| case, cooler | Check board and PSU mounting, usable GPU length and occupied slots, socket mounting, tower height and memory clearance. Liquid cooling remains unresolved. |
| storage | Require the same physical port to match the drive interface and form factor and remain usable with the primary GPU. |
| psu | Require the sum of GPU and board connector counts by normalized connector type. Require continuous output of at least ceil((CPU design load + GPU design load + platform allowance) × (100 + headroom percentage) / 100). |
| requirement | Enforce maximum budget in minor units, memory, storage and onboard Wi-Fi where requested. A missing price or mismatched currency prevents an aggregate price. |

The power defaults (100 W for the rest of the system, 25% extra headroom) are configurable engineering assumptions. Use qualified design loads and usable connector counts for the actual PSU cabling. The result is a model estimate. Case allowances must describe the intended installation. Current rules omit drives powered separately by the PSU, rail-level current limits, GPU electrical interface negotiation, model-specific interference and multi-device slot allocation. Use this profile for a single board-powered storage device. Additional customer-visible claims require additional evidence and rules.

A known violation takes precedence over unresolved checks. A required missing fact yields unknown. A check with no requirement, such as Wi-Fi on an unconstrained build, may be inapplicable. The report returns every evaluated code and machine outcome with a readable reason. Missing categories have explicit slot failures. CLI exit codes are 0 for passing scoped checks, 1 for an incompatible or unresolved build and 2 for invalid input.
