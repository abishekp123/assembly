import { describe, expect, it, vi } from "vitest";
import { readCatalog } from "../app/catalog/read.server";

function page(
  id: number,
  more: boolean,
  cursor: string | null,
  url: string | null = "https://example.test/p",
) {
  return Response.json({
    data: {
      shop: { currencyCode: "CAD" },
      productVariants: {
        pageInfo: { hasNextPage: more, endCursor: cursor },
        nodes: [
          {
            id: `gid://shopify/ProductVariant/${id}`,
            price: "10.50",
            availableForSale: true,
            product: {
              id: "gid://shopify/Product/1",
              status: "ACTIVE",
              onlineStoreUrl: url,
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
      .fn()
      .mockResolvedValueOnce(page(1, true, "c1"))
      .mockResolvedValueOnce(page(2, false, null, null));
    const batch = await readCatalog(read);
    expect(batch.variants.map((v) => v.available)).toEqual([true, false]);
    expect(read.mock.calls[1][1].variables.after).toBe("c1");
  });
  it("rejects cursor loops", async () => {
    const read = vi
      .fn()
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
      .fn()
      .mockResolvedValueOnce(page(1, true, "next"))
      .mockResolvedValueOnce(new Response(null, { status: 429 }));
    await expect(readCatalog(read)).rejects.toThrow("unavailable");
  });
});
