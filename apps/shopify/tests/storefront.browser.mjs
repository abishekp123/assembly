import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { chromium, webkit } from "playwright-core";

const extension = new URL("../extensions/assembly-configurator/", import.meta.url);
const [liquid, script, loader, css] = await Promise.all([
  readFile(new URL("blocks/configurator.liquid", extension), "utf8"),
  readFile(new URL("assets/configurator.js", extension), "utf8"),
  readFile(new URL("assets/configurator-loader.js", extension), "utf8"),
  readFile(new URL("assets/configurator.css", extension), "utf8"),
]);
const markup = liquid.split("{% schema %}")[0]
  .replace("{{ 'configurator.js' | asset_url | escape }}", "/en/configurator.js")
  .replace("{{ 'assembly-workbench.svg' | asset_url | escape }}", "/en/assembly-workbench.svg")
  .replaceAll("{{ cart.currency.iso_code | escape }}", "USD")
  .replace("{{ routes.root_url | escape }}", "/en")
  .replace("{{ routes.root_url | append: '/apps/assembly/' | replace: '//', '/' | escape }}", "/en/apps/assembly/")
  .replace("{{ block.shopify_attributes }}", "");
assert(!markup.includes("{{"), "Update the mocked Liquid substitutions");
const html = `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>${css}</style><body>${markup}<script async src="/en/configurator-loader.js"></script></body></html>`;
const categories = ["cpu", "motherboard", "memory", "gpu", "storage", "psu", "case", "cooler"];
const updatedAt = "2026-11-26T17:00:00.000000+00:00";
const gid = id => "gid://shopify/ProductVariant/" + id;

function solution(gpu = 103) {
  return {
    status: "optimal",
    verification: { status: "compatible", total_minor: 80000 },
    explanation: {
      bios_detail: "Fixture firmware",
      passed_checks: ["Compatible in fixture"],
      scope_disclosures: [],
      evidence_disclosures: [],
      attention_checks: [],
    },
    parts: categories.map((category, index) => {
      const id = gid(category === "gpu" ? gpu : 100 + index);
      return {
        id, category, model: "Demo " + category,
        spec: { kind: category },
        evidence_classification: "synthetic",
        offer: { variant_gid: id, price_minor: 10000, title: "Demo " + category },
      };
    }),
  };
}

async function setup(t, engine, viewport) {
  const browser = await engine.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  const state = {
    loads: 0, configure: [], validations: [], writes: [], price: 10000, stale: false, fail: "",
    currency: "USD",
    existing: { variant_id: 100, key: "unrelated", quantity: 2, original_price: 10000 },
    cart: [],
  };
  state.cart.push(state.existing);
  await page.route("**/en/**", async route => {
    const path = new URL(route.request().url()).pathname;
    const body = route.request().postDataJSON();
    switch (path) {
      case "/en/":
        return route.fulfill({ contentType: "text/html", body: html });
      case "/en/configurator-loader.js":
        return route.fulfill({ contentType: "text/javascript", body: loader });
      case "/en/configurator.js":
        state.loads++;
        return route.fulfill({ contentType: "text/javascript", body: script });
      case "/en/apps/assembly/intent":
        assert.match(body.text, /Wi-Fi/);
        return route.fulfill({ json: { draft: {
          currency: "USD", budget_minor: 95000, wifi: true, min_memory_gb: 32,
          min_storage_gb: 1000, intended_use: ["Gaming"], preferred_manufacturers: [],
          excluded_manufacturers: [], aesthetic_preferences: ["white"],
          clarifications: ["Confirm resolution."], unsupported: [], owned_components: [], mandatory_phrases: [],
        } } });
      case "/en/apps/assembly/configure": {
        state.configure.push(body);
        const solutions = body.budget_minor < 80000 ? [] : body.excluded_ids?.includes(gid(103))
          ? [solution(108)] : [solution(), solution(108)];
        return route.fulfill({ json: { solutions, updated_at: updatedAt, currency: state.currency, status: solutions.length ? "optimal" : "infeasible" } });
      }
      case "/en/apps/assembly/cart-validate": {
        state.validations.push(body);
        if (state.stale) return route.fulfill({ status: 409, json: { error: "catalog_empty" } });
        const lines = body.variant_gids.map(variant_gid => ({
          variant_gid, variant_id: Number(variant_gid.split("/").at(-1)),
          category: solution().parts.find(part => part.id === variant_gid)?.category ?? "gpu",
          quantity: 1, available: true, price_minor: state.price,
        }));
        return route.fulfill({ json: {
          valid: true, currency: "USD", lines, total_minor: state.price * 8,
          report: { status: "compatible" },
        } });
      }
      case "/en/cart.js":
        return route.fulfill({ json: { currency: "USD", items: state.cart } });
      case "/en/cart/add.js": {
        state.writes.push(body.items);
        const items = state.fail === "partial" ? body.items.slice(0, 3) : body.items;
        for (const item of items) {
          state.cart.push({
            variant_id: item.id, key: "build-" + item.id, quantity: item.quantity,
            properties: item.properties, original_price: state.price,
          });
        }
        if (state.fail === "partial") return route.fulfill({ status: 422, json: { status: 422 } });
        if (state.fail === "ambiguous") return route.abort("connectionreset");
        return route.fulfill({ json: { items } });
      }
      default:
        return route.fulfill({ status: 404, body: "Unexpected mocked route" });
    }
  });
  await page.goto("http://localhost:4175/en/");
  return { page, state };
}

function status(page, pattern) {
  return page.getByRole("status").filter({ hasText: pattern }).waitFor();
}

async function generate(page, budget = "950") {
  await page.getByRole("button", { name: "Enter requirements manually" }).click();
  await page.getByRole("spinbutton", { name: /maximum parts total/i }).fill(budget);
  await page.getByRole("button", { name: "Generate configurations" }).click();
}

async function select(page) {
  await page.getByRole("button", { name: "Select this build" }).first().click();
}

for (const [layout, engine, viewport] of [
  ["desktop Chromium", chromium, { width: 1280, height: 900 }],
  ["mobile WebKit", webkit, { width: 390, height: 844 }],
]) {
  test(`${layout} supports keyboard input, comparison, locks, replacement and brief edits with mocked Shopify`, async t => {
    const { page, state } = await setup(t, engine, viewport);
    assert.equal(state.loads, 0);
    assert.equal(await page.getByRole("button", { name: "Generate configurations" }).isVisible(), false);
    await page.keyboard.press("Tab");
    assert.equal(await page.locator("textarea").evaluate(field => field === document.activeElement), true);
    await page.keyboard.type("USD 950 gaming build with Wi-Fi");
    await page.getByRole("button", { name: "Review my requirements" }).focus();
    await page.keyboard.press("Enter");
    await status(page, /review your shopping brief/i);
    assert.equal(state.loads, 1);
    assert.equal(await page.getByRole("spinbutton", { name: /maximum parts total/i }).inputValue(), "950.00");
    assert.equal(await page.getByRole("checkbox", { name: /wi-fi/i }).isChecked(), true);
    assert.equal(await page.getByText("Confirm resolution.").isVisible(), true);
    await page.getByRole("button", { name: "Generate configurations" }).click();
    await status(page, /2 verified/);
    await page.locator(".assembly-comparison-panel summary").click();
    assert.equal(await page.getByRole("table", { name: "Compare components" }).isVisible(), true);
    await page.locator(".assembly-comparison-panel summary").click();
    const choices = page.locator("[data-choices] button");
    await choices.nth(1).click();
    assert.equal(await choices.nth(1).getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator("article[data-solution-index='0']").isVisible(), false);
    await choices.first().click();
    await page.getByRole("button", { name: "Lock CPU", exact: true }).first().click();
    await page.getByRole("button", { name: "Unlock CPU" }).first().waitFor();
    assert.deepEqual(state.configure.at(-1).locked, { cpu: gid(100) });
    await page.getByRole("button", { name: "Replace GPU" }).first().click();
    await page.getByText("Changed from previous build").waitFor();
    assert.deepEqual(state.configure.at(-1).excluded_ids, [gid(103)]);
    assert.deepEqual(state.configure.at(-1).locked, { cpu: gid(100) });
    await select(page);
    assert.equal(await page.getByRole("link", { name: "View cart" }).getAttribute("href"), "/en/cart");
    await page.getByRole("spinbutton", { name: /maximum parts total/i }).fill("1");
    assert.equal(await page.getByRole("button", { name: "Add to cart" }).isVisible(), false);
    await page.getByRole("button", { name: "Generate configurations" }).click();
    await status(page, /no verified build/i);
  });
}

test("cart revalidation blocks stale inventory and requires approval of updated prices", async t => {
  const { page, state } = await setup(t, chromium);
  await generate(page, "950.10");
  await status(page, /2 verified/);
  assert.equal(state.configure[0].budget_minor, 95010);
  await select(page);
  state.stale = true;
  await page.getByRole("button", { name: "Add to cart", exact: true }).click();
  await status(page, /refresh its inventory/);
  assert.equal(state.writes.length, 0);
  state.stale = false;
  state.price = 11000;
  await page.getByRole("button", { name: "Add to cart", exact: true }).click();
  await status(page, /prices changed/i);
  assert.equal(state.writes.length, 0);
  await page.getByRole("button", { name: /confirm prices/i }).click();
  await status(page, /all eight components/i);
  assert.equal(state.validations[0].budget_minor, 95010);
  assert.equal(state.validations[0].expected_catalog_updated_at, updatedAt);
  assert(Object.values(state.validations.at(-1).expected_prices).every(value => value === 11000));
  assert.equal(state.writes.length, 1);
});

test("cart readback recovers a partial failure and a lost response without duplicating parts", async t => {
  const { page, state } = await setup(t, chromium);
  await generate(page);
  await select(page);
  state.fail = "partial";
  await page.getByRole("button", { name: "Add to cart", exact: true }).evaluate(button => {
    button.click();
    button.click();
  });
  await status(page, /3 of 8 build parts/);
  assert.equal(state.writes.length, 1);
  state.fail = "ambiguous";
  await page.getByRole("button", { name: /retry missing parts/i }).click();
  await status(page, /all eight components/i);
  assert.deepEqual(state.writes.map(items => items.length), [8, 5]);
  assert.equal(state.cart.length, 9);
  assert.equal(state.cart[0], state.existing);
  assert.equal(new Set(state.cart.slice(1).map(item => item.variant_id)).size, 8);
  assert(state.cart.slice(1).every(item => item.quantity === 1));
  await select(page);
  await page.getByRole("button", { name: "Add to cart", exact: true }).click();
  await status(page, /all eight components/i);
  assert.equal(state.writes.length, 2);
});
