import { beforeEach, describe, expect, it, vi } from "vitest";
import { action } from "../app/routes/proxy.$";

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  configure: vi.fn(),
  readOffers: vi.fn(),
  validate: vi.fn(),
}));

vi.mock("../app/shopify.server", () => ({
  authenticate: { public: { appProxy: mocks.authenticate } },
}));
vi.mock("../app/catalog/gateway.server", () => ({
  configureBuild: mocks.configure,
  validateCart: mocks.validate,
}));
vi.mock("../app/catalog/read.server", () => ({ readLiveOffers: mocks.readOffers }));

const shop = "merchant.myshopify.com";
const cpu = "gid://shopify/ProductVariant/100";

function post(route: string, body: object) {
  const url = new URL("https://app.example.com/proxy/" + route);
  return action({
    url,
    pattern: "/proxy/*",
    params: { "*": route },
    context: {},
    request: new Request(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
}

describe("App Proxy request contract", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.authenticate.mockResolvedValue({ session: { shop }, admin: { graphql: vi.fn() } });
    mocks.configure.mockResolvedValue({ solutions: [] });
    mocks.readOffers.mockResolvedValue({ currency: "USD", offers: [] });
    mocks.validate.mockResolvedValue({ valid: false });
  });

  it.each([{}, { cpu }])("accepts a sparse lock map during configuration (%j)", async locked => {
    const response = await post("configure", { locked, owned: {} });
    expect(response.status).toBe(200);
    expect(mocks.configure).toHaveBeenCalledWith(shop, { locked, owned: {} });
  });

  it("retains a single selected lock during cart validation", async () => {
    const body = { locked: { cpu }, owned: {}, variant_gids: [cpu] };
    const response = await post("cart-validate", body);
    expect(response.status).toBe(200);
    expect(mocks.validate).toHaveBeenCalledWith(shop, {
      ...body,
      live_currency: "USD",
      live_offers: [],
    });
  });

  it("rejects an invalid category before calling the engine", async () => {
    const response = await post("configure", { locked: { monitor: cpu } });
    expect(response.status).toBe(422);
    expect(mocks.configure).not.toHaveBeenCalled();
  });

  it("uses the authenticated merchant identity and ignores one provided by the shopper", async () => {
    const response = await post("configure", { shop: "another.myshopify.com", locked: {} });
    expect(response.status).toBe(200);
    expect(mocks.configure).toHaveBeenCalledWith(shop, { locked: {} });
  });

  it("does no catalog or Shopify work when authentication denies a request", async () => {
    mocks.authenticate.mockRejectedValueOnce(new Response(null, { status: 400 }));
    await expect(post("cart-validate", { variant_gids: [cpu] })).rejects.toHaveProperty("status", 400);
    expect(mocks.readOffers).not.toHaveBeenCalled();
    expect(mocks.validate).not.toHaveBeenCalled();
  });
});
