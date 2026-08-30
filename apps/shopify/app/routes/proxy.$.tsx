import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { z } from "zod";
import { authenticate } from "../shopify.server";
import {
  configureBuild,
  interpretPrompt,
  summary,
  validateCart,
} from "../catalog/gateway.server";
import { readLiveOffers } from "../catalog/read.server";

const categorySchema = z.enum([
  "cpu",
  "motherboard",
  "memory",
  "gpu",
  "storage",
  "psu",
  "case",
  "cooler",
]);

const intentBodySchema = z.object({
  text: z.string().trim().min(1).max(2000),
});

const configureBodySchema = z.object({
  profile: z.enum(["platform-v1", "desktop-air-v1"]).optional(),
  budget_minor: z.number().int().min(0).max(1_000_000_000_000).nullable().optional(),
  min_memory_gb: z.number().int().min(1).max(1_000_000).nullable().optional(),
  min_storage_gb: z.number().int().min(1).max(1_000_000).nullable().optional(),
  require_wifi: z.boolean().optional(),
  locked: z.partialRecord(categorySchema, z.string().min(1).max(140)).optional(),
  owned: z.partialRecord(categorySchema, z.string().min(1).max(140)).optional(),
  preferred_ids: z.array(z.string().min(1).max(140)).max(32).optional(),
  excluded_ids: z.array(z.string().min(1).max(140)).max(64).optional(),
  excluded_manufacturers: z.array(z.string().min(1).max(140)).max(16).optional(),
  preferred_manufacturers: z.array(z.string().min(1).max(140)).max(16).optional(),
  prefer_color: z.string().min(1).max(140).nullable().optional(),
  strategy: z.enum(["lowest_price", "preferences_then_price"]).optional(),
  limit: z.number().int().min(1).max(3).optional(),
});

const variantGidSchema = z.string().regex(/^gid:\/\/shopify\/ProductVariant\/[1-9]\d{0,19}$/);

const cartValidateBodySchema = z.object({
  profile: z.enum(["platform-v1", "desktop-air-v1"]).optional(),
  variant_gids: z.array(variantGidSchema).min(1).max(8)
    .refine(gids => new Set(gids).size === gids.length),
  budget_minor: z.number().int().min(0).max(1_000_000_000_000).nullable().optional(),
  min_memory_gb: z.number().int().min(1).max(1_000_000).nullable().optional(),
  min_storage_gb: z.number().int().min(1).max(1_000_000).nullable().optional(),
  require_wifi: z.boolean().optional(),
  locked: z.partialRecord(categorySchema, z.string().min(1).max(140)).optional(),
  owned: z.partialRecord(categorySchema, z.string().min(1).max(140)).optional(),
  excluded_ids: z.array(z.string().min(1).max(140)).max(64).optional(),
  excluded_manufacturers: z.array(z.string().min(1).max(140)).max(16).optional(),
  expected_catalog_updated_at: z.iso.datetime({ offset: true }).optional(),
  expected_prices: z
    .record(variantGidSchema, z.number().int().min(0).max(1_000_000_000_000))
    .optional(),
});

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.public.appProxy(request);
  if (!session) {
    return Response.json({ error: "store_not_connected" }, { status: 503 });
  }
  try {
    const status = await summary(session.shop);
    return Response.json({
      shop: session.shop,
      state: status.state,
      currency: status.state === "empty" ? null : status.currency,
      updated_at: status.state === "empty" ? null : status.updated_at,
      mapped: status.state === "empty" ? 0 : status.mapped,
      synthetic: status.state === "empty" ? 0 : (status.synthetic ?? 0),
    });
  } catch {
    return Response.json({ error: "engine_unavailable" }, { status: 503 });
  }
}

export async function action({ request, params }: ActionFunctionArgs) {
  if (request.method !== "POST") {
    return Response.json({ error: "method_not_allowed" }, { status: 405 });
  }
  const { session, admin } = await authenticate.public.appProxy(request);
  if (!session || !admin) {
    return Response.json({ error: "store_not_connected" }, { status: 503 });
  }

  const route = params["*"] ?? "";
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }

  try {
    if (route === "intent") {
      const parsed = intentBodySchema.safeParse(rawBody);
      if (!parsed.success) {
        return Response.json({ error: "invalid_prompt" }, { status: 422 });
      }
      const result = await interpretPrompt(session.shop, parsed.data.text);
      return Response.json(result);
    }

    if (route === "configure") {
      const parsed = configureBodySchema.safeParse(rawBody);
      if (!parsed.success) {
        return Response.json({ error: "invalid_configuration_request" }, { status: 422 });
      }
      const result = await configureBuild(session.shop, parsed.data);
      return Response.json(result);
    }

    if (route === "cart-validate") {
      const parsed = cartValidateBodySchema.safeParse(rawBody);
      if (!parsed.success) {
        return Response.json({ error: "invalid_cart_request" }, { status: 422 });
      }
      const live = await readLiveOffers(admin.graphql, parsed.data.variant_gids);
      const result = await validateCart(session.shop, {
        ...parsed.data,
        live_currency: live.currency,
        live_offers: live.offers,
      });
      return Response.json(result);
    }

    return Response.json({ error: "not_found" }, { status: 404 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Service unavailable";
    const statusCode = message.includes("409") ? 409 : 503;
    return Response.json(
      {
        error: statusCode === 409 ? "catalog_empty" : "engine_unavailable",
        message:
          statusCode === 409
            ? "Merchant catalog has not been synchronized yet."
            : "Configuration service is temporarily unavailable.",
      },
      { status: statusCode },
    );
  }
}
