# Data provenance

| Fixture | Contents | Intended use |
| --- | --- | --- |
| [manufacturer-platform.json](fixtures/manufacturer-platform.json) | Selected facts transcribed from the AMD Ryzen 5 7600 and MSI PRO B650-P WIFI specification pages. Each record carries the source URL and review date. | Demonstrate three supported platform checks alongside unresolved firmware and a missing memory kit. Both parts are marked customer-owned for this example. |
| [desktop-synthetic.json](fixtures/desktop-synthetic.json) | Original, explicitly synthetic parts, shop, variants, prices, firmware and dimensions. | Reproducible rule boundaries, including exact fit and PSU rounding. No merchant inventory or benchmark measurements. |

Source pages were reviewed on 2026-11-24. AMD lists the CPU socket, supported chipsets, memory generation and maximum capacity. MSI lists socket, supported families, chipset, DDR generation, slot count and capacity. Neither page establishes which BIOS is installed on an individual board. CPU TDP is deliberately absent from the modeled load field. [AMD specification](https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7600.html) · [MSI specification](https://www.msi.com/Motherboard/PRO-B650-P-WIFI/Specification)

The fixture files contain normalized factual values and original test records. Manufacturer names and product marks belong to their owners. No product photos, manufacturer descriptions or third-party datasets are redistributed. The repository MIT license covers the original fixture encoding and synthetic examples. No bulk dataset license has been relied upon. The fixture links resolve to the files exercised inside the engine test image.
