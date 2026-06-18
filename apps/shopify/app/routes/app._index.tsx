import { useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";
import {
  begin,
  catalogItems,
  gateway,
  saveOverride,
  summary,
  type CatalogItemsResponse,
  type CatalogPartItem,
  type Summary,
} from "../catalog/gateway.server";
import { readCatalog } from "../catalog/read.server";

function formatMinor(minor: number | null, currency: string): string {
  if (minor === null) return "Unknown";
  return `${(minor / 100).toFixed(2)} ${currency}`;
}

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  try {
    const catalog: Summary = await summary(session.shop);
    const items: CatalogItemsResponse | null =
      catalog.state === "empty" ? null : await catalogItems(session.shop);
    return { shop: session.shop, catalog, items };
  } catch {
    return { shop: session.shop, catalog: null, items: null };
  }
}

export async function action({ request }: ActionFunctionArgs) {
  const { session, admin } = await authenticate.admin(request);
  const formData = await request.formData();
  const intent = String(formData.get("intent") || "sync");

  try {
    if (intent === "override") {
      const variantGid = String(formData.get("variant_gid") || "");
      const excluded = formData.get("excluded") === "true";
      const biosRaw = String(formData.get("installed_bios") || "").trim();
      const noteRaw = String(formData.get("attestation_note") || "").trim();
      await saveOverride(session.shop, {
        variant_gid: variantGid,
        excluded,
        installed_bios: biosRaw || null,
        attestation_note: noteRaw || null,
      });
      return {
        ok: true,
        message: "Saved merchant catalog override and provenance.",
      };
    }

    const ticket = await begin(session.shop);
    const batch = await readCatalog(admin.graphql);
    await gateway(session.shop, "/publish", "POST", { ticket, ...batch });
    return { ok: true, message: "Catalog reconciliation completed." };
  } catch (error) {
    if (error instanceof Response) throw error;
    return {
      ok: false,
      message:
        "Operation failed. Check the gateway connection, catalog limits, and Shopify access, then retry.",
    };
  }
}

function PartOverrideRow({
  part,
  currency,
  busy,
  onSave,
}: {
  part: CatalogPartItem;
  currency: string;
  busy: boolean;
  onSave: (payload: Record<string, string>) => void;
}) {
  const [bios, setBios] = useState(part.attested_bios ?? "");
  const [note, setNote] = useState(part.attestation_note ?? "");

  return (
    <s-table-row>
      <s-table-cell>
        <s-stack direction="block" gap="small">
          <s-text type="strong">
            {part.title || `${part.manufacturer} ${part.model}`}
          </s-text>
          <s-text color="subdued">
            {part.category} · {part.manufacturer} {part.model}
            {part.color ? ` · ${part.color}` : ""}
          </s-text>
        </s-stack>
      </s-table-cell>
      <s-table-cell>{formatMinor(part.price_minor, currency)}</s-table-cell>
      <s-table-cell>
        <s-badge tone={part.available ? "success" : "critical"}>
          {part.available ? "Available" : "Unavailable"}
        </s-badge>
      </s-table-cell>
      <s-table-cell>
        <s-stack direction="inline" gap="small">
          <s-badge
            tone={part.completeness === "present" ? "success" : "warning"}
          >
            {part.completeness}
          </s-badge>
          <s-badge
            tone={
              part.evidence_classification === "manufacturer"
                ? "info"
                : part.evidence_classification === "merchant"
                  ? "warning"
                  : "neutral"
            }
          >
            {part.evidence_classification === "synthetic"
              ? "Synthetic fixture"
              : part.evidence_classification === "merchant"
                ? "Merchant attested"
                : "Manufacturer"}
          </s-badge>
        </s-stack>
      </s-table-cell>
      <s-table-cell>
        {part.category === "motherboard" ? (
          <s-stack direction="block" gap="small">
            <s-text>
              BIOS: {part.installed_bios ?? "Unknown"} (
              {part.documented_firmware_count} qualified)
            </s-text>
            <s-grid gridTemplateColumns="1fr 1fr auto" gap="small" alignItems="end">
              <s-text-field
                label="Attested BIOS"
                name={`bios_${part.id}`}
                value={bios}
                placeholder="e.g. 7D78v10"
                onInput={(e: Event) =>
                  setBios((e.target as HTMLInputElement).value)
                }
              />
              <s-text-field
                label="Attestation note"
                name={`note_${part.id}`}
                value={note}
                placeholder="Batch label / inspection note"
                onInput={(e: Event) =>
                  setNote((e.target as HTMLInputElement).value)
                }
              />
              <s-button
                variant="secondary"
                disabled={busy}
                onClick={() =>
                  onSave({
                    intent: "override",
                    variant_gid: part.id,
                    excluded: String(part.excluded),
                    installed_bios: bios,
                    attestation_note: note,
                  })
                }
              >
                Save BIOS
              </s-button>
            </s-grid>
          </s-stack>
        ) : (
          <s-text color="subdued">—</s-text>
        )}
      </s-table-cell>
      <s-table-cell>
        <s-button
          variant={part.excluded ? "primary" : "secondary"}
          tone={part.excluded ? "auto" : "critical"}
          disabled={busy}
          onClick={() =>
            onSave({
              intent: "override",
              variant_gid: part.id,
              excluded: String(!part.excluded),
              installed_bios: bios,
              attestation_note: note,
            })
          }
        >
          {part.excluded ? "Include" : "Exclude"}
        </s-button>
      </s-table-cell>
    </s-table-row>
  );
}

export default function AssemblyHome() {
  const { shop, catalog, items } = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const busy = fetcher.state !== "idle";

  const submitOverride = (payload: Record<string, string>) => {
    fetcher.submit(payload, { method: "post" });
  };

  return (
    <s-page heading="Assembly">
      <s-section heading="Catalog synchronization">
        <s-stack direction="inline" gap="base" alignItems="center">
          <s-text type="strong">{shop}</s-text>
          {catalog && (
            <s-badge
              tone={
                catalog.state === "published"
                  ? "success"
                  : catalog.state === "stale"
                    ? "warning"
                    : "neutral"
              }
            >
              {catalog.state}
            </s-badge>
          )}
        </s-stack>

        {!catalog ? (
          <s-banner heading="Engine unavailable" tone="critical">
            The catalog service could not be reached. Verify ASSEMBLY_ENGINE_URL
            and ASSEMBLY_GATEWAY_TOKEN.
          </s-banner>
        ) : catalog.state === "empty" ? (
          <s-paragraph>
            Import Shopify variants to inspect hardware mappings, evidence
            classification, and solver eligibility.
          </s-paragraph>
        ) : (
          <s-stack direction="block" gap="base">
            <s-paragraph>
              {catalog.mapped} mapped of {catalog.scanned} scanned variants ·{" "}
              {catalog.unmapped} missing mappings · {catalog.rejected.length}{" "}
              invalid mappings · {catalog.excluded_count ?? 0} merchant
              excluded · {catalog.attested_count ?? 0} BIOS attestations.
            </s-paragraph>
            <s-paragraph color="subdued">
              Last synchronized {catalog.updated_at} · Currency{" "}
              {catalog.currency}
            </s-paragraph>
            {(catalog.synthetic ?? 0) > 0 && (
              <s-banner heading="Synthetic test inventory detected" tone="info">
                {catalog.synthetic} variant(s) carry test_fixture evidence.
                Synthetic fixtures validate compatibility, solver, and cart
                workflows and must never be presented as physically inspected
                hardware.
              </s-banner>
            )}
            {catalog.state === "stale" && (
              <s-banner heading="Catalog changes pending" tone="warning">
                Shopify reported product or inventory changes since the last
                snapshot. Reconcile before relying on storefront builds.
              </s-banner>
            )}
            {catalog.rejected.length > 0 && (
              <s-banner heading="Invalid hardware metafields" tone="critical">
                Review these variant IDs:{" "}
                {catalog.rejected.slice(0, 10).join(", ")}
              </s-banner>
            )}
          </s-stack>
        )}

        <s-button
          variant="primary"
          disabled={!catalog || busy}
          onClick={() => fetcher.submit({ intent: "sync" }, { method: "post" })}
        >
          {busy ? "Synchronizing…" : "Synchronize catalog"}
        </s-button>
        {fetcher.data && (
          <s-banner
            heading={fetcher.data.ok ? "Updated" : "Action failed"}
            tone={fetcher.data.ok ? "success" : "critical"}
          >
            {fetcher.data.message}
          </s-banner>
        )}
      </s-section>

      {items && items.parts.length > 0 && (
        <s-section heading="Mapped components and merchant evidence">
          <s-paragraph color="subdued">
            Merchant BIOS attestations are recorded with merchant provenance and
            never labelled as independent manufacturer or laboratory
            verification.
          </s-paragraph>
          <s-table variant="auto">
            <s-table-header-row>
              <s-table-header listSlot="primary">Component</s-table-header>
              <s-table-header listSlot="labeled" format="currency">
                Price
              </s-table-header>
              <s-table-header>Stock</s-table-header>
              <s-table-header>Evidence</s-table-header>
              <s-table-header>BIOS attestation</s-table-header>
              <s-table-header>Configurator</s-table-header>
            </s-table-header-row>
            <s-table-body>
              {items.parts.map((part) => (
                <PartOverrideRow
                  key={part.id}
                  part={part}
                  currency={items.currency ?? "USD"}
                  busy={busy}
                  onSave={submitOverride}
                />
              ))}
            </s-table-body>
          </s-table>
        </s-section>
      )}

      {items && items.unmapped_variants.length > 0 && (
        <s-section heading="Unmapped Shopify variants">
          <s-paragraph>
            Unmapped variants remain excluded from compatibility solving until
            you populate the JSON metafield custom.assembly_hardware and
            synchronize again.
          </s-paragraph>
          <s-unordered-list>
            {items.unmapped_variants.slice(0, 20).map((variant) => (
              <s-list-item key={variant.variant_gid}>
                {variant.title || variant.variant_gid} (
                {variant.variant_gid})
              </s-list-item>
            ))}
          </s-unordered-list>
        </s-section>
      )}

      <s-section heading="Storefront configurator">
        <s-paragraph>
          Add the Assembly PC Configurator app block to your Online Store theme.
          Storefront requests authenticate via Shopify App Proxy at{" "}
          /apps/assembly and revalidate live Shopify prices and inventory before
          cart insertion.
        </s-paragraph>
      </s-section>
    </s-page>
  );
}
