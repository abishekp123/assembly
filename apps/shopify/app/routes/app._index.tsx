import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";
import { begin, gateway, summary } from "../catalog/gateway.server";
import { readCatalog } from "../catalog/read.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  try {
    return { shop: session.shop, catalog: await summary(session.shop) };
  } catch {
    return { shop: session.shop, catalog: null };
  }
}

export async function action({ request }: ActionFunctionArgs) {
  const { session, admin } = await authenticate.admin(request);
  try {
    const ticket = await begin(session.shop);
    const batch = await readCatalog(admin.graphql);
    await gateway(session.shop, "/publish", "POST", { ticket, ...batch });
    return { message: "Catalog reconciliation completed." };
  } catch (error) {
    if (error instanceof Response) throw error;
    return {
      message:
        "Reconciliation failed. Check the gateway connection, catalog limits and Shopify access, then retry.",
    };
  }
}

export default function AssemblyHome() {
  const { shop, catalog } = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const busy = fetcher.state !== "idle";
  return (
    <s-page heading="Assembly">
      <s-section heading="Catalog synchronization">
        <s-paragraph>{shop}</s-paragraph>
        {!catalog ? (
          <s-paragraph>The catalog service is unavailable.</s-paragraph>
        ) : catalog.state === "empty" ? (
          <s-paragraph>
            Import variants to check their hardware mappings.
          </s-paragraph>
        ) : (
          <>
            <s-paragraph>
              {catalog.mapped} mapped of {catalog.scanned} scanned variants.{" "}
              {catalog.unmapped} missing mappings. {catalog.rejected.length}{" "}
              invalid mappings.
            </s-paragraph>
            <s-paragraph>
              Last synchronized {catalog.updated_at} · {catalog.currency}
            </s-paragraph>
            {catalog.state === "stale" && (
              <s-paragraph>
                Shopify reported changes. Reconcile before using this snapshot.
              </s-paragraph>
            )}
            {catalog.rejected.length > 0 && (
              <s-paragraph>
                Review these variant IDs:{" "}
                {catalog.rejected.slice(0, 10).join(", ")}
              </s-paragraph>
            )}
          </>
        )}
        <s-button
          variant="primary"
          disabled={!catalog || busy}
          onClick={() => fetcher.submit({}, { method: "post" })}
        >
          {busy ? "Synchronizing…" : "Synchronize catalog"}
        </s-button>
        {fetcher.data && <s-paragraph>{fetcher.data.message}</s-paragraph>}
      </s-section>
      <s-section heading="Hardware mappings">
        <s-paragraph>
          In Shopify, edit the variant JSON metafield custom.assembly_hardware
          to supply the manufacturer, model, specifications and evidence.
          Synchronize again after saving.
        </s-paragraph>
      </s-section>
    </s-page>
  );
}
