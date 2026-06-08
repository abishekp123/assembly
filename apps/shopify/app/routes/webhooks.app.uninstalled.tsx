import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { gateway } from "../catalog/gateway.server";
import db from "../db.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, session, topic } = await authenticate.webhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);

  // Webhook requests can trigger multiple times and after an app has already been uninstalled.
  // If this webhook already ran, the session may have been deleted previously.
  try {
    await gateway(shop, "", "DELETE");
  } catch {
    return new Response("Catalog cleanup unavailable", { status: 503 });
  }
  if (session) {
    await db.session.deleteMany({ where: { shop } });
  }

  return new Response();
};
