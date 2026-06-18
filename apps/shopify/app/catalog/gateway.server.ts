import { z } from "zod";

const summarySchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("empty") }),
  z.object({
    state: z.enum(["published", "stale"]),
    updated_at: z.string(),
    observed_at: z.string().nullable().optional(),
    currency: z.string(),
    scanned: z.number().int(),
    mapped: z.number().int(),
    unmapped: z.number().int(),
    synthetic: z.number().int().optional(),
    excluded_count: z.number().int().optional(),
    attested_count: z.number().int().optional(),
    rejected: z.array(z.string()),
  }),
]);
export type Summary = z.infer<typeof summarySchema>;

export interface CatalogPartItem {
  id: string;
  category: string;
  manufacturer: string;
  model: string;
  color: string | null;
  price_minor: number | null;
  currency: string;
  available: boolean;
  title: string | null;
  variant_title: string | null;
  handle: string | null;
  online_store_url: string | null;
  image_url: string | null;
  inventory_quantity: number | null;
  completeness: string;
  evidence_classification: "synthetic" | "merchant" | "manufacturer";
  installed_bios: string | null;
  documented_firmware_count: number;
  excluded: boolean;
  attested_bios: string | null;
  attestation_note: string | null;
}

export interface UnmappedVariantItem {
  variant_gid: string;
  product_gid: string;
  title: string | null;
  variant_title: string | null;
  price_minor: number;
  available: boolean;
}

export interface CatalogItemsResponse {
  state: "empty" | "published" | "stale";
  updated_at?: string | null;
  observed_at?: string | null;
  currency?: string;
  scanned?: number;
  mapped?: number;
  unmapped?: number;
  synthetic?: number;
  parts: CatalogPartItem[];
  unmapped_variants: UnmappedVariantItem[];
  rejected: string[];
}

export async function shopGateway(
  shop: string,
  path: string,
  method = "GET",
  body?: unknown,
  extraHeaders?: Record<string, string>,
) {
  const origin = process.env.ASSEMBLY_ENGINE_URL;
  const token = process.env.ASSEMBLY_GATEWAY_TOKEN;
  if (!origin || !token) throw new Error("Merchant gateway is not configured");
  const url = new URL(`/internal/shops/${encodeURIComponent(shop)}${path}`, origin);
  const response = await fetch(url, {
    method,
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(extraHeaders ?? {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      `Catalog gateway returned ${response.status}${detail ? `: ${detail}` : ""}`,
    );
  }
  return response.json() as Promise<unknown>;
}

export async function gateway(
  shop: string,
  suffix: string,
  method = "GET",
  body?: unknown,
  eventId?: string,
  extraHeaders?: Record<string, string>,
) {
  return shopGateway(shop, `/catalog${suffix}`, method, body, {
    ...(eventId ? { "event-id": eventId } : {}),
    ...(extraHeaders ?? {}),
  });
}

export async function summary(shop: string): Promise<Summary> {
  return summarySchema.parse(await gateway(shop, ""));
}

export async function begin(shop: string): Promise<string> {
  return z
    .object({ ticket: z.uuid() })
    .parse(await gateway(shop, "/begin", "POST")).ticket;
}

export async function catalogItems(shop: string): Promise<CatalogItemsResponse> {
  return (await gateway(shop, "/items")) as CatalogItemsResponse;
}

export async function saveOverride(
  shop: string,
  payload: {
    variant_gid: string;
    excluded: boolean;
    installed_bios: string | null;
    attestation_note: string | null;
  },
) {
  return gateway(shop, "/overrides", "POST", payload);
}

export async function interpretPrompt(shop: string, text: string) {
  return shopGateway(shop, "/intent", "POST", { text });
}

export async function configureBuild(shop: string, payload: unknown) {
  return shopGateway(shop, "/configure", "POST", payload);
}

export async function validateCart(shop: string, payload: unknown) {
  return shopGateway(shop, "/cart/validate", "POST", payload);
}
