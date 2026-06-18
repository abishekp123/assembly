import { z } from "zod";
import { CATALOG_QUERY, LIVE_VARIANTS_QUERY } from "./query.server";

const currencySchema = z.enum(["CAD", "USD", "EUR", "GBP"]);

const pageSchema = z.object({
  data: z.object({
    shop: z.object({ currencyCode: currencySchema }),
    productVariants: z.object({
      pageInfo: z.object({
        hasNextPage: z.boolean(),
        endCursor: z.string().nullable(),
      }),
      nodes: z.array(
        z.object({
          id: z.string(),
          title: z.string().optional(),
          price: z.string(),
          availableForSale: z.boolean(),
          inventoryQuantity: z.number().int().nullable().optional(),
          product: z.object({
            id: z.string(),
            title: z.string().optional(),
            handle: z.string().optional(),
            status: z.string(),
            onlineStoreUrl: z.string().nullable(),
            featuredImage: z
              .object({
                url: z.string(),
                altText: z.string().nullable().optional(),
              })
              .nullable()
              .optional(),
          }),
          metafield: z.object({ value: z.string() }).nullable(),
        }),
      ),
    }),
  }),
});

const liveVariantsSchema = z.object({
  data: z.object({
    shop: z.object({ currencyCode: currencySchema }),
    nodes: z.array(
      z
        .object({
          id: z.string(),
          title: z.string().optional(),
          price: z.string(),
          availableForSale: z.boolean(),
          inventoryQuantity: z.number().int().nullable().optional(),
          product: z.object({
            id: z.string(),
            title: z.string().optional(),
            status: z.string(),
            onlineStoreUrl: z.string().nullable(),
          }),
        })
        .nullable(),
    ),
  }),
});

export interface Variant {
  variant_gid: string;
  product_gid: string;
  price: string;
  available: boolean;
  mapping_json: string | null;
  title?: string | null;
  variant_title?: string | null;
  handle?: string | null;
  online_store_url?: string | null;
  image_url?: string | null;
  image_alt?: string | null;
  inventory_quantity?: number | null;
}

export interface LiveOffer {
  variant_gid: string;
  price: string;
  available: boolean;
  title: string | null;
  variant_title: string | null;
  inventory_quantity: number | null;
}

type GraphqlExecutor<TVariables> = (
  query: string,
  options: {
    variables: TVariables;
    signal: AbortSignal;
    tries: number;
  },
) => Promise<Response>;

export type ReadPage = GraphqlExecutor<{ after: string | null }>;
export type ReadLiveNodes = GraphqlExecutor<{ ids: string[] }>;

export async function readCatalog(read: ReadPage) {
  let after: string | null = null;
  let currency: z.infer<typeof currencySchema> | undefined;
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
        title: node.product.title ?? null,
        variant_title:
          node.title && node.title !== "Default Title" ? node.title : null,
        handle: node.product.handle ?? null,
        online_store_url: node.product.onlineStoreUrl ?? null,
        image_url: node.product.featuredImage?.url ?? null,
        image_alt: node.product.featuredImage?.altText ?? null,
        inventory_quantity: node.inventoryQuantity ?? null,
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

export async function readLiveOffers(
  read: ReadLiveNodes,
  variantGids: string[],
): Promise<{
  currency: z.infer<typeof currencySchema>;
  offers: LiveOffer[];
}> {
  const signal = AbortSignal.timeout(15_000);
  const response = await read(LIVE_VARIANTS_QUERY, {
    variables: { ids: variantGids },
    signal,
    tries: 3,
  });
  if (!response.ok) throw new Error("Shopify live variant check unavailable");
  const body = await response.json();
  if (body.errors?.length)
    throw new Error("Shopify returned an incomplete live variant response");
  const { data } = liveVariantsSchema.parse(body);
  const offers: LiveOffer[] = [];
  for (const node of data.nodes) {
    if (!node) continue;
    offers.push({
      variant_gid: node.id,
      price: node.price,
      available:
        node.availableForSale &&
        node.product.status === "ACTIVE" &&
        Boolean(node.product.onlineStoreUrl),
      title: node.product.title ?? null,
      variant_title:
        node.title && node.title !== "Default Title" ? node.title : null,
      inventory_quantity: node.inventoryQuantity ?? null,
    });
  }
  return { currency: data.shop.currencyCode, offers };
}
