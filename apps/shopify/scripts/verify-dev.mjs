// Validate the published dev snapshot against the seed manifest, then run the tenant API.
import assert from "node:assert/strict";
import fs from "node:fs";
import { catalogItems, configureBuild } from "../app/catalog/gateway.server.ts";

const shop = "assembly-demo-ees1knuh.myshopify.com";
const origin = new URL(
  process.env.ASSEMBLY_ENGINE_URL ?? "http://127.0.0.1:8100",
);
assert.ok(["localhost", "127.0.0.1"].includes(origin.hostname));
process.env.ASSEMBLY_ENGINE_URL = origin.origin;
const manifest = JSON.parse(
  fs.readFileSync(
    new URL(
      "../../../datasets/fixtures/dev-store-catalog.json",
      import.meta.url,
    ),
  ),
);
const catalog = await catalogItems(shop);
assert.equal(catalog.state, "published");
assert.equal(catalog.rejected.length, 0);
assert.ok(Date.now() - Date.parse(catalog.observed_at) < 30 * 60 * 1000);
const byHandle = new Map(catalog.parts.map((part) => [part.handle, part]));
for (const item of manifest.products.filter((item) => item.mapping)) {
  const part = byHandle.get(item.handle);
  assert.ok(part, item.handle);
  assert.match(part.id, /^gid:\/\/shopify\/ProductVariant\/\d+$/);
  assert.equal(part.price_minor, Math.round(Number(item.price) * 100));
  assert.equal(part.inventory_quantity, item.quantity);
  assert.equal(part.available, item.quantity > 0);
  assert.equal(part.currency, catalog.currency);
}
const constraints = {
  budget_minor: 180000,
  min_memory_gb: 32,
  min_storage_gb: 1000,
  require_wifi: true,
  prefer_color: "white",
  limit: 3,
};
const result = await configureBuild(shop, constraints);
assert.equal(result.status, "optimal");
assert.equal(result.solutions.length, 3);
for (const choice of result.solutions) {
  assert.equal(choice.parts.length, 8);
  assert.equal(new Set(choice.parts.map((p) => p.category)).size, 8);
  assert.equal(choice.verification.status, "compatible");
  assert.equal(
    choice.verification.total_minor,
    choice.parts.reduce((n, p) => n + p.offer.price_minor, 0),
  );
  assert.ok(choice.verification.total_minor <= constraints.budget_minor);
  assert.ok(
    choice.parts.every(
      (p) => p.offer.available && p.offer.inventory_quantity > 0,
    ),
  );
}
const zero = await configureBuild(shop, { ...constraints, budget_minor: 0 });
assert.equal(zero.status, "infeasible");
const unavailable = await configureBuild(shop, {
  ...constraints,
  locked: { gpu: byHandle.get("asm-syn-gpu-out-of-stock").id },
});
assert.equal(unavailable.solutions.length, 0);
const fw = await configureBuild(shop, {
  ...constraints,
  locked: {
    cpu: byHandle.get("amd-ryzen-5-7600-manufacturer").id,
    motherboard: byHandle.get("msi-pro-b650-p-wifi-manufacturer").id,
  },
});
assert.equal(fw.status, "unknown");
assert.ok(fw.verification_gaps.some((c) => c.code === "cpu.firmware"));
const timeout = await configureBuild(shop, { ...constraints, time_limit_s: 0 });
assert.equal(timeout.status, "unknown");
assert.equal(timeout.termination, "time_limit");
await assert.rejects(
  configureBuild(shop, { ...constraints, budget_minor: -1 }),
);
console.log(
  JSON.stringify(
    {
      shop,
      currency: result.currency,
      observed_at: catalog.observed_at,
      mapped: catalog.mapped,
      unmapped: catalog.unmapped,
      synthetic: catalog.synthetic,
      rejected: catalog.rejected.length,
      request: constraints,
      results: result.solutions.map((s) => ({
        status: s.status,
        total_minor: s.verification.total_minor,
        verified: s.verification.status,
        parts: s.parts.map((p) => ({
          category: p.category,
          variant: p.id,
          price_minor: p.offer.price_minor,
          quantity: p.offer.inventory_quantity,
          evidence: p.evidence_classification,
        })),
        checks: s.verification.checks.length,
      })),
      infeasible_budget: zero.status,
      out_of_stock: unavailable.status,
      missing_firmware: fw.status,
      missing_codes: fw.verification_gaps.map((c) => c.code),
      time_limit: timeout.termination,
    },
    null,
    2,
  ),
);
