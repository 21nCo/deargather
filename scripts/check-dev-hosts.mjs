// Fails when wrangler.jsonc's env.dev could serve a production hostname (see scripts/dev-hosts.mjs).
// `pnpm deploy:dev` runs it first, so a dev deploy never takes over deargather.co.
//
//   node scripts/check-dev-hosts.mjs
import { readFileSync } from "node:fs";
import { devPatterns, parseJsonc, productionHostsInDev } from "./dev-hosts.mjs";

const config = parseJsonc(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
const problems = productionHostsInDev(config);
if (problems.length) {
  console.error("Refusing to deploy dev: wrangler.jsonc env.dev overlaps production.");
  for (const problem of problems) console.error(`- ${problem}`);
  process.exit(1);
}
console.log(`env.dev routes: ${devPatterns(config).join(", ") || "(none)"}; no production host.`);
