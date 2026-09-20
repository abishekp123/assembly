import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";

// This opt-in check populates a disposable Shopify cart in a new browser context.
const preview = new URL(
  process.env.ASSEMBLY_PREVIEW_URL ?? "http://127.0.0.1:9293",
);
assert(
  ["localhost", "127.0.0.1"].includes(preview.hostname),
  "Use the local Shopify CLI preview",
);
const origin = preview.origin;
const output = new URL("../.shopify/acceptance/", import.meta.url);
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.setDefaultTimeout(15_000);
const config = "assembly-configurator";
const status = page.locator(config).getByRole("status");
const issues = [];
let cartWrites = 0;
page.on("request", (request) => {
  if (
    request.method() === "POST" &&
    new URL(request.url()).pathname.endsWith("/cart/add.js")
  ) {
    cartWrites++;
  }
});
page.on("pageerror", (error) => issues.push(error.name));
const step = async (name, fn) => {
  try {
    const result = await fn();
    console.log(name, "OK");
    return result;
  } catch (error) {
    console.error(
      name,
      error.message.split("\n")[0],
      "status:",
      await status.textContent({ timeout: 1000 }).catch(() => "unavailable"),
      "page errors:",
      issues,
    );
    throw Error(name, { cause: error });
  }
};
const capture = (locator, name) =>
  locator.screenshot({
    path: new URL(name, output).pathname,
    animations: "disabled",
  });

async function captureVisible(locator, name) {
  // Keep the theme's fixed header above the screenshot crop.
  await locator.evaluate((element) => {
    element.scrollIntoView({ block: "start", behavior: "instant" });
    window.scrollBy({ top: -120, behavior: "instant" });
  });
  const box = await locator.boundingBox();
  const viewport = page.viewportSize();
  assert(box && box.y >= 0 && box.y < viewport.height);
  await page.screenshot({
    path: new URL(name, output).pathname,
    animations: "disabled",
    clip: {
      x: box.x,
      y: box.y,
      width: box.width,
      height: Math.min(box.height, viewport.height - box.y),
    },
  });
}
try {
  await step("storefront", async () => {
    const res = await page.goto(origin, { waitUntil: "domcontentloaded" });
    assert.equal(res.status(), 200);
    await page.getByRole("heading", { name: "Build your PC" }).waitFor();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.locator(config).scrollIntoViewIfNeeded();
    await page.waitForFunction((selector) => {
      for (
        let node = document.querySelector(selector);
        node;
        node = node.parentElement
      ) {
        if (Number(getComputedStyle(node).opacity) < 0.99) return false;
      }
      return true;
    }, config);
    await page
      .locator(".assembly-workbench img")
      .evaluate((image) => image.decode());
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: new URL("storefront.png", output).pathname,
      animations: "disabled",
    });
  });
  const block = page.locator(config);
  const proxy = await block.getAttribute("data-proxy");
  const root = await page.evaluate(() => window.Shopify.routes.root);
  const local = (path) => new URL(root + path, origin).href;
  const app = (path) => new URL(proxy + path, origin).href;
  const json = async (resp) => {
    assert.equal(resp.status(), 200);
    return resp.json();
  };
  const cart = () => page.request.get(local("cart.js")).then(json);
  const submit = async (route, button) => {
    const [response] = await Promise.all([
      page.waitForResponse(
        (r) => r.url() === app(route) && r.request().method() === "POST",
      ),
      button.click(),
    ]);
    if (!response.ok()) {
      const error = await response.json().catch(() => ({}));
      console.error(route, response.status(), error.error ?? "non-JSON error");
    }
    return {
      body: await json(response),
      request: response.request().postDataJSON(),
    };
  };
  const summary = await step("signed summary", () =>
    page.request.get(app("")).then(json),
  );
  assert.equal(summary.shop, "assembly-demo-ees1knuh.myshopify.com");
  assert.equal(summary.currency, "USD");
  assert.equal(summary.mapped, 32);
  await step("signed intent", async () => {
    await block
      .locator("textarea")
      .fill(
        "Build a white gaming PC under 1800 USD with 32 GB RAM, Wi-Fi and 1 TB SSD",
      );
    const { body } = await submit(
      "intent",
      block.getByRole("button", { name: "Review my requirements" }),
    );
    assert.equal(body.draft.currency, "USD");
    await block
      .getByRole("button", { name: "Generate configurations" })
      .waitFor();
  });
  const solve = (name, button) =>
    step(name, async () => {
      const { body, request } = await submit("configure", button);
      assert.equal(body.currency, "USD");
      assert.equal(body.solutions.length, 3);
      for (const entry of body.solutions) {
        assert.equal(entry.parts.length, 8);
        assert.equal(entry.verification.status, "compatible");
        assert(
          entry.verification.checks.every(
            (check) => check.outcome === "compatible",
          ),
        );
      }
      await status.filter({ hasText: "3 verified configurations" }).waitFor();
      return { body, request };
    });
  const results = block.locator("[data-results]");
  const article = results.locator("article").first();
  const first = await solve(
    "three verified builds",
    block.getByRole("button", { name: "Generate configurations" }),
  );
  const id = (build, category) =>
    build.parts.find((part) => part.category === category).offer.variant_gid;
  const cpu = id(first.body.solutions[0], "cpu");
  const locked = await solve(
    "lock CPU",
    article.getByRole("button", { name: "Lock CPU", exact: true }),
  );
  assert.equal(locked.request.locked.cpu, cpu);
  assert(locked.body.solutions.every((build) => id(build, "cpu") === cpu));
  const gpu = id(locked.body.solutions[0], "gpu");
  const replacement = await solve(
    "replace GPU",
    article.getByRole("button", { name: "Replace GPU" }),
  );
  assert.equal(replacement.request.locked.cpu, cpu);
  assert(replacement.request.excluded_ids.includes(gpu));
  assert(
    replacement.body.solutions.every(
      (build) => id(build, "cpu") === cpu && id(build, "gpu") !== gpu,
    ),
  );
  const selectedIndex = replacement.body.solutions.findIndex((build) =>
    build.parts.every((part) => part.evidence_classification === "synthetic"),
  );
  assert(selectedIndex >= 0, "Expected a fully synthetic build");
  const selected = replacement.body.solutions[selectedIndex];
  await block.locator("[data-choices] button").nth(selectedIndex).click();
  const selectedArticle = results.locator("article").nth(selectedIndex);
  const expected = new Set(
    selected.parts.map((part) =>
      Number(part.offer.variant_gid.split("/").at(-1)),
    ),
  );
  const unrelated = Object.values(replacement.body.catalog_options)
    .flat()
    .find(
      (part) =>
        part.evidence_classification === "synthetic" &&
        part.offer?.available &&
        part.offer.inventory_quantity > 0 &&
        !expected.has(Number(part.offer.variant_gid.split("/").at(-1))),
    );
  assert(unrelated, "Expected an unrelated synthetic variant");
  const unrelatedId = Number(unrelated.offer.variant_gid.split("/").at(-1));
  await step("seed unrelated line in isolated cart", async () => {
    assert.equal((await cart()).item_count, 0);
    await json(
      await page.request.post(local("cart/add.js"), {
        data: { items: [{ id: unrelatedId, quantity: 1 }] },
      }),
    );
    assert.equal((await cart()).item_count, 1);
  });
  const before = await cart();
  await selectedArticle.scrollIntoViewIfNeeded();
  await capture(selectedArticle, "verified-build.png");
  await block.locator(".assembly-comparison-panel summary").click();
  const compare = block.getByRole("region", { name: "Build comparison" });
  await step("responsive workspace at five widths", async () => {
    for (const width of [1440, 1280, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      assert(
        await block.evaluate((el) => {
          const { left, right } = el.getBoundingClientRect();
          const viewport = document.documentElement.clientWidth;
          return (
            left >= 0 &&
            right <= viewport + 1 &&
            document.documentElement.scrollWidth <= viewport + 1
          );
        }),
        `Unexpected horizontal page overflow at ${width}px`,
      );
    }
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await compare.focus();
  assert(
    await compare.evaluate(
      (region) =>
        region === document.activeElement &&
        region.scrollWidth > region.clientWidth,
    ),
  );
  await captureVisible(
    block.locator(".assembly-comparison-panel"),
    "mobile-comparison.png",
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await selectedArticle
    .getByRole("button", { name: "Select this build" })
    .click();
  const { body: live } = await step("signed live-offer validation", () =>
    submit(
      "cart-validate",
      block.getByRole("button", { name: "Add to cart", exact: true }),
    ),
  );
  assert.equal(live.valid, true);
  assert.equal(live.report.status, "compatible");
  assert.equal(live.currency, "USD");
  assert.equal(live.price_changed, false);
  assert.equal(live.availability_changed, false);
  assert.equal(live.total_minor, selected.verification.total_minor);
  assert.deepEqual(
    new Set(live.lines.map((line) => line.variant_id)),
    expected,
  );
  await step("independent cart.js verification", async () => {
    await block.getByRole("button", { name: "Build added" }).waitFor();
    const after = await cart();
    assert.equal(after.currency, "USD");
    const quantity = (cart, id) =>
      cart.items
        .filter((item) => item.variant_id === id)
        .reduce((sum, item) => sum + item.quantity, 0);
    for (const variantId of expected) {
      assert.equal(quantity(after, variantId) - quantity(before, variantId), 1);
      const item = after.items.find((item) => item.variant_id === variantId);
      assert.equal(
        item.original_price,
        live.lines.find((line) => line.variant_id === variantId).price_minor,
      );
    }
    assert.equal(after.item_count - before.item_count, 8);
    for (const line of before.items)
      assert(
        after.items.some(
          (item) => item.key === line.key && item.quantity === line.quantity,
        ),
      );
    await captureVisible(
      block.locator("[data-cart]"),
      "verified-cart-summary.png",
    );
    const evidence = {
      store: summary.shop,
      currency: live.currency,
      baseline_configurations: first.body.solutions.length,
      locked_configurations: locked.body.solutions.length,
      replacement_configurations: replacement.body.solutions.length,
      replacement_rule_counts: replacement.body.solutions.map(
        (build) => build.verification.checks.length,
      ),
      cart_quantity_increments: [...expected].map((variantId) => ({
        variant_id: variantId,
        increment: quantity(after, variantId) - quantity(before, variantId),
      })),
      unrelated_lines_preserved: before.items.length,
      subtotal_minor: live.total_minor,
    };
    await writeFile(
      new URL("result.json", output),
      JSON.stringify(evidence, null, 2) + "\n",
    );
    console.log(
      JSON.stringify({
        cartVerified: expected.size,
        preserved: before.items.length,
        subtotal: live.total_minor,
        checks: evidence.replacement_rule_counts,
      }),
    );
  });
  await step("duplicate submission preserves the cart", async () => {
    const completed = await cart();
    const priorWrites = cartWrites;
    await selectedArticle
      .getByRole("button", { name: "Select this build" })
      .click();
    await submit(
      "cart-validate",
      block.getByRole("button", { name: "Add to cart", exact: true }),
    );
    await block.getByRole("button", { name: "Build added" }).waitFor();
    assert.equal(cartWrites, priorWrites);
    assert.deepEqual(
      (await cart()).items.map((item) => [item.key, item.quantity]),
      completed.items.map((item) => [item.key, item.quantity]),
    );
  });
  await step("storefront cart page", async () => {
    await block.getByRole("link", { name: "View cart" }).click();
    await page.waitForURL((url) => url.pathname.endsWith("/cart"));
    await page.locator("main").waitFor();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await capture(page.locator("main"), "shopify-cart.png");
  });
} finally {
  await browser.close();
}
