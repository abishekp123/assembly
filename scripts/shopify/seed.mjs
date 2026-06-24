#!/usr/bin/env node
/**
 * Idempotently seed Assembly synthetic and manufacturer-spec fixtures onto the
 * Shopify development store via `shopify store execute`.
 *
 * Usage:
 *   node scripts/shopify/seed.mjs [--store assembly-demo-ees1knuh.myshopify.com] [--dry-run]
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SCRIPTS_DIR = path.join(ROOT, "scripts/shopify");
const FIXTURE_PATH = path.join(ROOT, "datasets/fixtures/dev-store-catalog.json");

function parseArgs(argv) {
  let store = "assembly-demo-ees1knuh.myshopify.com";
  let dryRun = false;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--store" && argv[i + 1]) {
      store = argv[++i];
    } else if (argv[i] === "--dry-run") {
      dryRun = true;
    }
  }
  return { store, dryRun };
}

function runShopify(store, queryFile, variables, allowMutations = false) {
  const args = [
    "store",
    "execute",
    "--store",
    store,
    "--query-file",
    path.join(SCRIPTS_DIR, queryFile),
    "--json",
  ];
  if (variables !== undefined) {
    args.push("--variables", JSON.stringify(variables));
  }
  if (allowMutations) {
    args.push("--allow-mutations");
  }
  const stdout = execFileSync("shopify", args, {
    cwd: ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const lines = stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    try {
      const parsed = JSON.parse(lines[i]);
      if (parsed && "data" in parsed) {
        return parsed.data;
      }
    } catch {
      // ignore non-JSON progress lines
    }
  }
  // Multi-line JSON fallback
  const jsonStart = stdout.indexOf("\n{");
  const candidate = jsonStart >= 0 ? stdout.slice(jsonStart + 1) : stdout;
  const parsed = JSON.parse(candidate);
  if (parsed && "data" in parsed) {
    return parsed.data;
  }
  throw new Error(`Unexpected shopify CLI output for ${queryFile}`);
}

function main() {
  const { store, dryRun } = parseArgs(process.argv.slice(2));
  const fixture = JSON.parse(fs.readFileSync(FIXTURE_PATH, "utf8"));
  const target = runShopify(store, "target.graphql");

  const activeLocation = target.locations.nodes.find((loc) => loc.isActive);
  if (!activeLocation) {
    throw new Error("No active Shopify location found");
  }
  const onlineStorePub = target.publications.nodes.find((pub) =>
    pub.catalog?.title?.includes("Online Store"),
  );
  if (!onlineStorePub) {
    throw new Error("Online Store publication not found");
  }

  console.log(
    JSON.stringify({
      store: target.shop.myshopifyDomain,
      currency: target.shop.currencyCode,
      location: activeLocation.id,
      onlineStorePublication: onlineStorePub.id,
      productsToSeed: fixture.products.length,
      dryRun,
    }),
  );

  let created = 0;
  let updated = 0;
  let published = 0;

  for (const item of fixture.products) {
    const existingData = runShopify(store, "existing.graphql", {
      identifier: { handle: item.handle },
      publication: onlineStorePub.id,
    });
    const existing = existingData.productByIdentifier;

    const variantInput = {
      optionValues: [{ optionName: "Title", name: "Default Title" }],
      sku: item.sku,
      price: item.price,
      inventoryItem: { tracked: true },
      inventoryQuantities: [
        {
          locationId: activeLocation.id,
          name: "available",
          quantity: item.quantity,
        },
      ],
      ...(item.mapping
        ? {
            metafields: [
              {
                namespace: "custom",
                key: "assembly_hardware",
                type: "json",
                value: JSON.stringify(item.mapping),
              },
            ],
          }
        : {}),
    };

    const productInput = {
      ...(existing ? { id: existing.id } : {}),
      title: item.title,
      handle: item.handle,
      vendor: item.vendor,
      productType: item.productType,
      descriptionHtml: `<p>${item.description}</p>`,
      status: "ACTIVE",
      tags: item.tags,
      productOptions: [{ name: "Title", values: [{ name: "Default Title" }] }],
      variants: [variantInput],
    };

    if (dryRun) {
      console.log(`[dry-run] ${existing ? "UPDATE" : "CREATE"} ${item.handle}`);
      continue;
    }

    const res = runShopify(
      store,
      "create.graphql",
      { input: productInput },
      true,
    );
    const result = res.productSet;
    if (result.userErrors?.length) {
      throw new Error(
        `productSet failed for ${item.handle}: ${JSON.stringify(result.userErrors)}`,
      );
    }
    const productId = result.product.id;
    if (existing) {
      updated += 1;
    } else {
      created += 1;
    }

    if (!existing?.publishedOnPublication) {
      const pubRes = runShopify(
        store,
        "publish.graphql",
        {
          id: productId,
          input: [{ publicationId: onlineStorePub.id }],
        },
        true,
      );
      if (pubRes.publishablePublish.userErrors?.length) {
        throw new Error(
          `publish failed for ${item.handle}: ${JSON.stringify(pubRes.publishablePublish.userErrors)}`,
        );
      }
      published += 1;
    }
    console.log(`${existing ? "Updated" : "Created"} ${item.handle} -> ${productId}`);
  }

  console.log(JSON.stringify({ created, updated, published, total: fixture.products.length }));
}

main();
