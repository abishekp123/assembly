import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { gateway } from "../catalog/gateway.server";

export async function action({ request }: ActionFunctionArgs) {
  const { shop } = await authenticate.webhook(request);
  const event = request.headers.get("X-Shopify-Event-Id");
  if (!event) return new Response("Missing event identity", { status: 400 });
  try {
    await gateway(shop, "/invalidate", "POST", undefined, event);
    return new Response();
  } catch {
    return new Response("Catalog unavailable", { status: 503 });
  }
}
