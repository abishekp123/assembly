import assert from "node:assert/strict";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const [, , backupPath, uploadPath] = process.argv;
assert(backupPath && uploadPath && resolve(backupPath) !== resolve(uploadPath),
  "Pass separate theme backup and upload directories");
const source = dirname(fileURLToPath(import.meta.url));

async function get(path) {
  const json = await readFile(resolve(backupPath, path), "utf8");
  return JSON.parse(json.replace(/^\s*\/\*[\s\S]*?\*\/\s*/, ""));
}
async function save(path, data) {
  await writeFile(resolve(uploadPath, path), JSON.stringify(data, null, 2) + "\n", { flag: "wx" });
}

const index = await get("templates/index.json");
const cart = await get("templates/cart.json");
const groups = await Promise.all(["header", "footer"].map(type => get(`sections/${type}-group.json`)));
const builder = Object.entries(index.sections).filter(([, section]) =>
  Object.values(section.blocks ?? {}).some(block => block.type.startsWith("shopify://apps/assembly/blocks/configurator/")));
assert.equal(builder.length, 1, "Expected one installed Assembly app block");
assert.equal(cart.sections["cart-items"]?.type, "main-cart-items");
assert.equal(cart.sections["cart-footer"]?.type, "main-cart-footer");

for (const directory of ["assets", "sections", "templates"]) {
  await mkdir(resolve(uploadPath, directory), { recursive: true });
}
for (const [id, section] of Object.entries(index.sections)) {
  if (id === builder[0][0]) {
    section.settings.include_margins = false;
  } else {
    section.disabled = true;
  }
}
if (cart.sections["featured-collection"]?.type === "featured-collection") {
  cart.sections["featured-collection"].disabled = true;
}
await save("templates/index.json", index);
await save("templates/cart.json", cart);
for (const group of groups) {
  assert(["header", "footer"].includes(group.type));
  for (const section of Object.values(group.sections)) section.disabled = true;
  group.sections["assembly-demo"] = {
    type: "assembly-demo-shell",
    settings: { placement: group.type },
  };
  group.order.push("assembly-demo");
  await save(`sections/${group.type}-group.json`, group);
}
for (const path of ["assets/assembly-demo-theme.css", "assets/assembly-inter.woff2", "assets/assembly-plex-mono.woff2", "sections/assembly-demo-shell.liquid"]) {
  await copyFile(resolve(source, path), resolve(uploadPath, path));
}
