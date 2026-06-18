import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { gateway } from "../catalog/gateway.server";
import db from "../db.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, topic } = await authenticate.webhook(request);
  console.log(`Received ${topic} webhook for ${shop}`);
  try {
    await gateway(shop, "", "DELETE");
  } catch {
    return new Response("Catalog cleanup unavailable", { status: 503 });
  }
  await db.session.deleteMany({ where: { shop } });
  return new Response();
};
