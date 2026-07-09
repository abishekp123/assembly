// Run from the repository root with Node 22.18+ and an authenticated Shopify CLI.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readCatalog } from "../app/catalog/read.server.ts";
import { begin, gateway, summary } from "../app/catalog/gateway.server.ts";

const shop = "assembly-demo-ees1knuh.myshopify.com";
const run = promisify(execFile);
const engine = new URL(
  process.env.ASSEMBLY_ENGINE_URL ?? "http://127.0.0.1:8100",
);
if (!["localhost", "127.0.0.1"].includes(engine.hostname))
  throw new Error("Expected local engine");
process.env.ASSEMBLY_ENGINE_URL = engine.origin;
const ticket = await begin(shop);
const batch = await readCatalog(async (query, { variables, signal }) => {
  // The CLI uses the operator's stored Shopify auth. Keep engine credentials local.
  const env = Object.fromEntries(
    ["PATH", "HOME", "LANG", "TMPDIR", "XDG_CONFIG_HOME"]
      .filter((k) => process.env[k])
      .map((k) => [k, process.env[k]]),
  );
  const { stdout } = await run(
    "shopify",
    [
      "store",
      "execute",
      "--store",
      shop,
      "--version",
      "2026-10",
      "--query",
      query,
      "--variables",
      JSON.stringify(variables),
      "--json",
      "--no-input",
    ],
    { signal, env, maxBuffer: 6 * 1024 * 1024 },
  );
  return Response.json(JSON.parse(stdout));
});
await gateway(shop, "/publish", "POST", { ticket, ...batch });
console.log(JSON.stringify(await summary(shop)));
