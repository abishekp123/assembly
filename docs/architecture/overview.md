# Architecture

```mermaid
flowchart LR
    Shopper --> Theme[Theme app extension]
    Theme --> Gateway[Shopify React Router app]
    Merchant --> Gateway
    Gateway --> Admin[Shopify Admin GraphQL]
    Gateway --> Engine[Private FastAPI engine]
    Engine --> Catalog[(PostgreSQL)]
    Engine --> Intent[Intent provider or form]
    Engine --> Solver[CP-SAT]
    Solver --> Rules[Independent compatibility checks]
    Theme --> Cart[Shopify Ajax cart]
```

The diagram describes the release target. The milestone ledger identifies the parts available today. The authenticated app owns Shopify sessions and the merchant identity. The engine owns normalized facts, commercial snapshots, constraint semantics and deterministic reports. Technical facts carry their own evidence. A price or stock update must never alter a specification.

Keep a single transaction boundary per catalog publication. Future jobs will key all catalog reads by verified shop and snapshot. Customer text can propose requirements only. A fresh commerce check must authorize checkout. Logs and reports must distinguish fixture input from live observations.
