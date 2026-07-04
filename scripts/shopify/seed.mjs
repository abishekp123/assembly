#!/usr/bin/env node
/**
 * Idempotently seed Assembly synthetic and manufacturer-spec fixtures onto the
 * Shopify development store via `shopify store execute`.
 *
 * Usage:
 *   node scripts/shopify/seed.mjs [--store assembly-demo-ees1knuh.myshopify.com] [--dry-run]
 */

import { execFileSync } from "node:child_process";
import { isDeepStrictEqual } from "node:util";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEV_STORE = "assembly-demo-ees1knuh.myshopify.com";
const DEV_SHOP_ID = "gid://shopify/Shop/75786616934";
const ORGANIZATION = "249916062";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SCRIPTS_DIR = path.join(ROOT, "scripts/shopify");
const FIXTURE_PATH = path.join(ROOT, "datasets/fixtures/dev-store-catalog.json");

function parseArgs(argv) {
  let store = DEV_STORE;
  let dryRun = false;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--store" && argv[i + 1]) {
      store = argv[++i];
    } else if (argv[i] === "--dry-run") {
      dryRun = true;
    } else {
      throw new Error("Invalid seed command argument");
    }
  }
  if (store !== DEV_STORE) throw new Error("Seeding is limited to the designated development store");
  return { store, dryRun };
}

function runShopify(store, queryFile, variables, allowMutations = false) {
  const args = [
    "store",
    "execute",
    "--store",
    store,
    "--version", "2026-10",
    "--no-input",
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
  let stdout;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      stdout = execFileSync("shopify", args, {
        cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 60_000,
      });
      break;
    } catch (error) {
      let details;
      try { details = JSON.parse(error.stdout).error; } catch { /* CLI transport failure */ }
      const retryable = details?.type === "abort" || error.code === "ETIMEDOUT"
        || /ECONNRESET|ETIMEDOUT|throttl|socket hang up|fetch failed/i.test(details?.message ?? "");
      if (allowMutations || !retryable || attempt === 2) {
        throw new Error(`Shopify failed during ${queryFile}: ${details?.code || details?.type || "transport failure"}. Re-run to reconcile by handle.`);
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500 * (attempt + 1));
    }
  }
  const parsed = JSON.parse(stdout);
  if (!parsed.data || parsed.errors?.length) throw new Error(`GraphQL failed for ${queryFile}`);
  return parsed.data;
}

function main() {
  const { store, dryRun } = parseArgs(process.argv.slice(2));
  const fixture = JSON.parse(fs.readFileSync(FIXTURE_PATH, "utf8"));
  const stores = JSON.parse(execFileSync("shopify", ["store", "list", "--type", "dev",
    "--organization-id", ORGANIZATION, "--no-input", "--json"], {encoding:"utf8"}));
  if (!stores.stores.some(s => s.id === DEV_SHOP_ID && s.store === store && s.type === "dev")) {
    throw new Error("Target development store identity could not be verified");
  }
  if (new Set(fixture.products.map(p => p.handle)).size !== fixture.products.length
      || new Set(fixture.products.map(p => p.sku)).size !== fixture.products.length) {
    throw new Error("Duplicate fixture handles or SKUs");
  }
  const target = runShopify(store, "target.graphql");

  if (target.shop.id !== DEV_SHOP_ID || target.shop.myshopifyDomain !== store) throw new Error("Unexpected authenticated shop");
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
  let unchanged = 0;

  for (const item of fixture.products) {
    const existingData = runShopify(store, "existing.graphql", {
      identifier: { handle: item.handle },
      publication: onlineStorePub.id,
      location: activeLocation.id,
    });
    const existing = existingData.productByIdentifier;

    const variant = existing?.variants.nodes[0];
    if (existing && (existing.variants.nodes.length !== 1 || variant.sku !== item.sku
      || !existing.tags.includes(item.mapping?.evidence?.[0]?.kind === "manufacturer"
        ? "assembly-manufacturer-fixture" : "assembly-synthetic-fixture"))) {
      throw new Error(`Refusing to overwrite unowned product at ${item.handle}`);
    }
    const variantInput = {
      ...(variant ? { id: variant.id } : {}),
      optionValues: [{ optionName: "Title", name: "Default Title" }],
      price: item.price,
      inventoryItem: { sku: item.sku, tracked: true },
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

    const matches = existing && existing.title === item.title && existing.vendor === item.vendor
      && existing.productType === item.productType && existing.status === "ACTIVE"
      && existing.descriptionHtml === productInput.descriptionHtml
      && item.tags.every(tag => existing.tags.includes(tag))
      && Number(variant.price) === Number(item.price) && variant.inventoryItem.tracked
      && variant.inventoryItem.inventoryLevel?.quantities[0]?.quantity === item.quantity
      && isDeepStrictEqual(JSON.parse(variant.metafield?.value ?? "null"), item.mapping ?? null);
    if (matches && existing.publishedOnPublication) {
      unchanged += 1;
      continue;
    }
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

  console.log(JSON.stringify({ created, updated, unchanged, published, total: fixture.products.length }));
}

main();
