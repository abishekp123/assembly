import type { LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  return { shop: session.shop };
}

export default function AssemblyHome() {
  const { shop } = useLoaderData<typeof loader>();
  return (
    <s-page heading="Assembly">
      <s-section heading="Connected store">
        <s-paragraph>{shop}</s-paragraph>
        <s-paragraph>Catalog synchronization is pending setup.</s-paragraph>
      </s-section>
    </s-page>
  );
}
