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

// Runs a program without a shell, so no platform's command shims or quoting are involved: a JavaScript entry point
// with this Node, anything else (such as pnpm's native binary) directly.
function run(program, programArgs) {
  const js = /\.[cm]?js$/.test(program);
  const result = spawnSync(js ? process.execPath : program, js ? [program, ...programArgs] : programArgs, {
    stdio: "inherit",
  });
  if (result.error) console.error(`Could not run ${program}: ${result.error.message}`);
  if (result.status !== 0) process.exit(result.status ?? 1);
}

check();
if (deploy) {
  // pnpm sets npm_execpath to its own executable or entry script when it runs `pnpm deploy:dev`.
  const pnpm = process.env.npm_execpath;
  if (!pnpm) {
    console.error("Run this through pnpm (`pnpm deploy:dev`), which provides the build command.");
    process.exit(1);
  }
  run(pnpm, ["run", "build"]);
  check();
  run(fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url)), [
    "deploy",
    "--env",
    "dev",
    "--config",
    configPath,
  ]);
}
