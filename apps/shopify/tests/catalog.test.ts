import { afterEach, describe, expect, it, vi } from "vitest";
import { readCatalog, readLiveOffers } from "../app/catalog/read.server";
import { gateway, shopGateway } from "../app/catalog/gateway.server";

function publication() {
  return Response.json({data:{publications:{nodes:[{id:"gid://shopify/Publication/1",name:"Online Store"}],
    pageInfo:{hasNextPage:false,endCursor:null}}}});
}

function page(
  id: number,
  more: boolean,
  cursor: string | null,
  published = true,
) {
  return Response.json({
    data: {
      shop: { currencyCode: "CAD" },
      productVariants: {
        pageInfo: { hasNextPage: more, endCursor: cursor },
        nodes: [
          {
            id: `gid://shopify/ProductVariant/${id}`,
            title: "Default Title",
            price: "10.50",
            availableForSale: true,
            inventoryQuantity: 4,
            product: {
              id: "gid://shopify/Product/1",
              title: `Synthetic Part ${id}`,
              handle: `synthetic-part-${id}`,
              status: "ACTIVE",
              publishedOnPublication: published,
              onlineStoreUrl: null,
              featuredImage: {
                url: "https://cdn.shopify.com/example.png",
                altText: "Synthetic Part",
              },
            },
            metafield: null,
          },
        ],
      },
    },
  });
}

describe("catalog pagination", () => {
  it("reconciles all pages and treats unpublished products as unavailable", async () => {
    const read = vi
      .fn().mockResolvedValueOnce(publication())
      .mockResolvedValueOnce(page(1, true, "c1"))
      .mockResolvedValueOnce(page(2, false, null, false));
    const batch = await readCatalog(read);
    expect(batch.variants.map((v) => v.available)).toEqual([true, false]);
    expect(batch.variants[0].title).toBe("Synthetic Part 1");
    expect(batch.variants[0].variant_title).toBeNull();
    expect(batch.variants[0].inventory_quantity).toBe(4);
    expect(read.mock.calls[2][1].variables.after).toBe("c1");
  });

  it("rejects cursor loops", async () => {
    const read = vi
      .fn().mockResolvedValueOnce(publication())
      .mockImplementation(async () => page(1, true, "repeat"));
    await expect(readCatalog(read)).rejects.toThrow("advance");
  });

  it("rejects partial GraphQL data", async () => {
    await expect(
      readCatalog(async () =>
        Response.json({ errors: [{ message: "THROTTLED" }], data: {} }),
      ),
    ).rejects.toThrow("incomplete");
  });

  it("propagates a failed later page without publishing its predecessor", async () => {
    const read = vi
      .fn().mockResolvedValueOnce(publication())
      .mockResolvedValueOnce(page(1, true, "next"))
      .mockResolvedValueOnce(new Response(null, { status: 429 }));
    await expect(readCatalog(read)).rejects.toThrow("unavailable");
  });
});

describe("live cart offer reader", () => {
  it("extracts live price and availability from Shopify variant nodes", async () => {
    const read = vi.fn().mockResolvedValueOnce(publication()).mockResolvedValueOnce(
      Response.json({
        data: {
          shop: { currencyCode: "USD" },
          nodes: [
            {
              id: "gid://shopify/ProductVariant/10",
              title: "White",
              price: "149.99",
              availableForSale: true,
              inventoryQuantity: 2,
              product: {
                id: "gid://shopify/Product/10",
                title: "Test Case",
                status: "ACTIVE",
                onlineStoreUrl: null,
                publishedOnPublication: true,
              },
            },
            null,
          ],
        },
      }),
    );
    const live = await readLiveOffers(read, [
      "gid://shopify/ProductVariant/10",
      "gid://shopify/ProductVariant/11",
    ]);
    expect(live.currency).toBe("USD");
    expect(live.offers).toHaveLength(1);
    expect(live.offers[0]).toMatchObject({
      variant_gid: "gid://shopify/ProductVariant/10",
      price: "149.99",
      available: true,
      variant_title: "White",
    });
  });
});

describe("gateway client", () => {
  const originalUrl = process.env.ASSEMBLY_ENGINE_URL;
  const originalToken = process.env.ASSEMBLY_GATEWAY_TOKEN;

  afterEach(() => {
    process.env.ASSEMBLY_ENGINE_URL = originalUrl;
    process.env.ASSEMBLY_GATEWAY_TOKEN = originalToken;
    vi.restoreAllMocks();
  });

  it("sends shop-scoped bearer requests and forwards webhook metadata headers", async () => {
    process.env.ASSEMBLY_ENGINE_URL = "http://127.0.0.1:8100";
    process.env.ASSEMBLY_GATEWAY_TOKEN = "secret-token";
    const fetchMock = vi
      .fn()
      .mockImplementation(() => Promise.resolve(Response.json({ acknowledged: true })));
    vi.stubGlobal("fetch", fetchMock);

    await gateway(
      "demo.myshopify.com",
      "/invalidate",
      "POST",
      undefined,
      "evt-1",
      { "x-shopify-topic": "products/update" },
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(
      "http://127.0.0.1:8100/internal/shops/demo.myshopify.com/catalog/invalidate",
    );
    expect(init.headers).toMatchObject({
      Authorization: "Bearer secret-token",
      "event-id": "evt-1",
      "x-shopify-topic": "products/update",
    });

    await expect(shopGateway("demo.myshopify.com", "/intent", "POST", { text: "pc" })).resolves.toEqual({
      acknowledged: true,
    });
  });
});
