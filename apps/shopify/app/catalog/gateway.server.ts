import { z } from "zod";

const summarySchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("empty") }),
  z.object({
    state: z.enum(["published", "stale"]),
    updated_at: z.string(),
    currency: z.string(),
    scanned: z.number().int(),
    mapped: z.number().int(),
    unmapped: z.number().int(),
    rejected: z.array(z.string()),
  }),
]);
export type Summary = z.infer<typeof summarySchema>;

export async function gateway(
  shop: string,
  suffix: string,
  method = "GET",
  body?: unknown,
  eventId?: string,
) {
  const origin = process.env.ASSEMBLY_ENGINE_URL;
  const token = process.env.ASSEMBLY_GATEWAY_TOKEN;
  if (!origin || !token) throw new Error("Merchant gateway is not configured");
  const url = new URL(
    `/internal/shops/${encodeURIComponent(shop)}/catalog${suffix}`,
    origin,
  );
  const response = await fetch(url, {
    method,
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(eventId ? { "event-id": eventId } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok)
    throw new Error(`Catalog gateway returned ${response.status}`);
  return response.json() as Promise<unknown>;
}

export async function summary(shop: string): Promise<Summary> {
  return summarySchema.parse(await gateway(shop, ""));
}

export async function begin(shop: string): Promise<string> {
  return z
    .object({ ticket: z.uuid() })
    .parse(await gateway(shop, "/begin", "POST")).ticket;
}
