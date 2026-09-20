# Assembly design direction

Assembly should feel like a well-made workbench. The shopper brings a budget and a use case, compares actual parts, then refines one build with the price in view.

| Decision | Apply it |
| --- | --- |
| Type | Inter for the interface, with a tightly set editorial headline. IBM Plex Mono for price, units and technical details. Local Latin WOFF2 files on the development theme. The reusable extension uses system fallbacks when the merchant supplies no font tokens. |
| Color | Warm canvas `#f5f4ef`, paper `#fff`, ink `#20221f`, muted `#565a51` and rule `#d6d7d1`. Use `#a33e20` for accessible accent text and primary controls, with `#d45e35` for illustration. |
| Space and shape | Use a 4, 8, 12, 16, 24, 32 and 48 px scale. Use shared baselines, fine rules and restrained 6–10 px corners. |
| Entry | Pair an editorial brief with an original exploded hardware illustration. Bring the native requirements inputs forward on small screens. |
| Comparison | Show total, headroom and what differs. Keep a single build workspace visible, with a sticky estimate and review action on wider screens. Give the comparison its own horizontal scroll region. |
| Evidence and purchase | Use native disclosures for specifications and grouped checks. Label demonstration parts and illustrative stand-ins. Show a line-item review and the status of live validation before linking to Shopify’s cart. |
| Interaction | Use visible keyboard focus, 44 px touch targets and short color transitions. Respect reduced motion. Keep live status messages close to the current task. |

Framework and NZXT make parts, specs and selection legible. Apply that hierarchy to a smaller eight-part build. [Framework](https://frame.work/) · [NZXT](https://nzxt.com/)

Teenage Engineering uses precise industrial linework and Apple gives products room to read. Linear shows how a dense workspace can stay coherent. Use those principles with Assembly’s own geometry, color and layout. [Teenage Engineering](https://teenage.engineering/) · [Apple](https://www.apple.com/) · [Linear](https://linear.app/)

Review shadcn/ui and Radix for control states and disclosure behavior, and Mobbin’s screen library for the sequencing of mobile commerce. Use Liquid, native controls, scoped CSS Grid and Flexbox. Open Props informs the token structure. A few vendored Lucide paths handle actions. CSS transitions cover motion. Playwright checks the real theme at 1440, 1280, 768, 390 and 320 px. [shadcn/ui](https://ui.shadcn.com/) · [Radix UI](https://www.radix-ui.com/) · [Mobbin](https://mobbin.com/) · [Open Props](https://open-props.style/) · [Lucide](https://lucide.dev/) · [Motion](https://motion.dev/) · [Playwright](https://playwright.dev/)
