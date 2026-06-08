import { z } from "zod";
import { CATALOG_QUERY } from "./query.server";

const pageSchema = z.object({
  data: z.object({
    shop: z.object({ currencyCode: z.enum(["CAD", "USD", "EUR", "GBP"]) }),
    productVariants: z.object({
      pageInfo: z.object({
        hasNextPage: z.boolean(),
        endCursor: z.string().nullable(),
      }),
      nodes: z.array(
        z.object({
          id: z.string(),
          price: z.string(),
          availableForSale: z.boolean(),
          product: z.object({
            id: z.string(),
            status: z.string(),
            onlineStoreUrl: z.string().nullable(),
          }),
          metafield: z.object({ value: z.string() }).nullable(),
        }),
      ),
    }),
  }),
});

interface Variant {
  variant_gid: string;
  product_gid: string;
  price: string;
  available: boolean;
  mapping_json: string | null;
}

type ReadPage = (
  query: string,
  options: {
    variables: { after: string | null };
    signal: AbortSignal;
    tries: number;
  },
) => Promise<Response>;

export async function readCatalog(read: ReadPage) {
  let after: string | null = null;
  let currency: string | undefined;
  const observed_at = new Date().toISOString();
  const variants: Variant[] = [];
  const cursors = new Set<string>();
  const signal = AbortSignal.timeout(45_000);
  for (;;) {
    // The SDK retries transient responses. A failed page aborts the publication.
    const response = await read(CATALOG_QUERY, {
      variables: { after },
      signal,
      tries: 3,
    });
    if (!response.ok) throw new Error("Shopify catalog page unavailable");
    const body = await response.json();
    if (body.errors?.length)
      throw new Error("Shopify returned an incomplete catalog page");
    const { data } = pageSchema.parse(body);
    if (currency && currency !== data.shop.currencyCode)
      throw new Error("Shop currency changed");
    currency = data.shop.currencyCode;
    const { nodes, pageInfo } = data.productVariants;
    for (const node of nodes) {
      variants.push({
        variant_gid: node.id,
        product_gid: node.product.id,
        price: node.price,
        available:
          node.availableForSale &&
          node.product.status === "ACTIVE" &&
          Boolean(node.product.onlineStoreUrl),
        mapping_json: node.metafield?.value ?? null,
      });
    }
    if (variants.length > 5000)
      throw new Error("Full import exceeds 5000 variants");
    if (!pageInfo.hasNextPage) return { currency, observed_at, variants };
    if (
      !pageInfo.endCursor ||
      cursors.has(pageInfo.endCursor) ||
      nodes.length === 0
    ) {
      throw new Error("Shopify pagination did not advance");
    }
    after = pageInfo.endCursor;
    cursors.add(after);
  }
}
