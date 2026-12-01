// Fails when wrangler.jsonc's env.dev could serve a production hostname (see scripts/dev-hosts.mjs).
//
//   node scripts/check-dev-hosts.mjs            check only
//   node scripts/check-dev-hosts.mjs --deploy   check, build, check again, then `wrangler deploy --env dev` pinned to
//                                               this wrangler.jsonc (`pnpm deploy:dev`). Any other argument is refused,
//                                               so no flag can change the routes after the check.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { devPatterns, productionHostsInDev, readEnv } from "./dev-hosts.mjs";

const configPath = fileURLToPath(new URL("../wrangler.jsonc", import.meta.url));
const args = process.argv.slice(2);
const deploy = args.length === 1 && args[0] === "--deploy";
if (args.length && !deploy) {
  console.error(`Refusing: unexpected arguments ${JSON.stringify(args)}. Use no arguments, or --deploy alone.`);
  process.exit(1);
}

function check() {
  const dev = readEnv(configPath, "dev");
  const problems = productionHostsInDev(dev, readEnv(configPath, "production"));
  if (problems.length) {
    console.error("Refusing to deploy dev: wrangler.jsonc env.dev overlaps production.");
    for (const problem of problems) console.error(`- ${problem}`);
    process.exit(1);
  }
  console.log(`env.dev routes: ${devPatterns(dev).join(", ") || "(none)"}; no production host.`);
}

function run(command, commandArgs) {
  const result = spawnSync(command, commandArgs, { stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

check();
if (deploy) {
  run("pnpm", ["run", "build"]);
  check();
  run("pnpm", ["exec", "wrangler", "deploy", "--env", "dev", "--config", configPath]);
}
