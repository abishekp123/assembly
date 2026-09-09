# Architecture

```mermaid
flowchart LR
    Shopper --> Theme[Theme app extension]
    Theme --> Proxy[Signed Shopify App Proxy]
    Proxy --> Gateway[Shopify React Router app]
    Merchant --> Gateway
    Gateway --> Admin[Shopify Admin GraphQL]
    Gateway --> Engine[Private FastAPI engine]
    Engine --> Catalog[(PostgreSQL)]
    Engine --> Intent[Intent provider or form]
    Engine --> Solver[CP-SAT]
    Solver --> Rules[Independent compatibility checks]
    Theme --> Cart[Shopify Ajax cart]
```

The app establishes the merchant identity using Shopify’s App Proxy authenticator and an offline session. It owns Admin GraphQL, catalog publication, and the mapping and override interface. The private engine owns normalized hardware facts, tenant-scoped catalog snapshots, intent handling, CP-SAT search and the independent verifier. Technical facts carry their own evidence. Price and stock updates leave those specifications unchanged.

The shopper confirms a brief before generating builds. Locks and replacements constrain another solve against the same merchant’s catalog. The cart gateway reads live Shopify offers, verifies the same requirements against the current published catalog and presents changed prices for approval. The theme writes validated variants to the locale-aware Shopify Ajax cart and reads it back. Private line properties identify this build’s additions for recovery within the same browser tab. Stock and prices can change before checkout.

Catalog publication has a single transaction boundary. Catalog reads are isolated by the signed merchant identity passed from the gateway. The private gateway credential is trusted to assert that identity. Engine credentials and Shopify sessions stay server-side. Fixture use requires explicit development-store opt-in. See [security and operations](../../SECURITY.md) and [supported compatibility profiles](compatibility.md).
