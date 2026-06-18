import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { gateway } from "../catalog/gateway.server";

export async function action({ request }: ActionFunctionArgs) {
  const { shop, topic } = await authenticate.webhook(request);
  const event =
    request.headers.get("X-Shopify-Event-Id") ||
    request.headers.get("X-Shopify-Webhook-Id");
  if (!event) return new Response("Missing event identity", { status: 400 });
  const triggeredAt = request.headers.get("X-Shopify-Triggered-At");
  const extraHeaders: Record<string, string> = {};
  if (topic) extraHeaders["x-shopify-topic"] = topic;
  if (triggeredAt) extraHeaders["x-shopify-triggered-at"] = triggeredAt;
  try {
    await gateway(shop, "/invalidate", "POST", undefined, event, extraHeaders);
    return new Response();
  } catch {
    return new Response("Catalog unavailable", { status: 503 });
  }
}
