// Fails when wrangler.jsonc's env.dev could serve a production hostname (see scripts/dev-hosts.mjs).
//
//   node scripts/check-dev-hosts.mjs            check only
//   node scripts/check-dev-hosts.mjs --deploy   check, build, start the build locally (scripts/smoke-worker.mjs), then copy wrangler.jsonc to a snapshot beside it, check
//                                               the snapshot and run `wrangler deploy --env dev --config <snapshot>`
//                                               (`pnpm deploy:dev`), so the deploy uses exactly the config that was
//                                               checked. Any other argument is refused, so no flag can change the
//                                               routes after the check.
import { spawn } from "node:child_process";
import { copyFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { devPatterns, productionHostsInDev, readEnv } from "./dev-hosts.mjs";

const configPath = fileURLToPath(new URL("../wrangler.jsonc", import.meta.url));
const args = process.argv.slice(2);
const deploy = args.length === 1 && args[0] === "--deploy";
if (args.length && !deploy) {
  console.error(`Refusing: unexpected arguments ${JSON.stringify(args)}. Use no arguments, or --deploy alone.`);
  process.exit(1);
}

function check(path) {
  const dev = readEnv(path, "dev");
  const problems = productionHostsInDev(dev, readEnv(path, "production"));
  if (problems.length) {
    console.error("Refusing to deploy dev: wrangler.jsonc env.dev overlaps production.");
    for (const problem of problems) console.error(`- ${problem}`);
    process.exit(1);
  }
  console.log(`env.dev routes: ${devPatterns(dev).join(", ") || "(none)"}; no production host.`);
}

// Ctrl-C or SIGTERM during a deploy cancels it: the signal is passed on to the running step, no later step starts,
// and the script exits non-zero (so the exit handler below still runs), at once if no step is running.
let current = null;
let cancelled = false;
function cancel(signal) {
  cancelled = true;
  if (current) current.kill(signal);
  else process.exit(1);
}

// Runs a program without a shell, so no platform's command shims or quoting are involved: a JavaScript entry point
// with this Node, anything else (such as pnpm's native binary) directly.
function run(program, programArgs) {
  if (cancelled) process.exit(1);
  const js = /\.[cm]?js$/.test(program);
  return new Promise((resolve) => {
    current = spawn(js ? process.execPath : program, js ? [program, ...programArgs] : programArgs, { stdio: "inherit" });
    current.on("error", (error) => {
      console.error(`Could not run ${program}: ${error.message}`);
      process.exit(1);
    });
    current.on("exit", (code) => {
      current = null;
      if (cancelled || code !== 0) process.exit(code || 1);
      resolve();
    });
  });
}

check(configPath);
if (deploy) {
  process.on("SIGINT", cancel);
  process.on("SIGTERM", cancel);
  // pnpm sets npm_execpath to its own executable or entry script when it runs `pnpm deploy:dev`.
  const pnpm = process.env.npm_execpath;
  if (!pnpm) {
    console.error("Run this through pnpm (`pnpm deploy:dev`), which provides the build command.");
    process.exit(1);
  }
  await run(pnpm, ["run", "build"]);
  // A Worker that builds can still fail to start; refuse to deploy one whose pages error or hang.
  await run(pnpm, ["run", "smoke:worker"]);
  // Beside wrangler.jsonc, so the paths in it resolve the same way. Removed on any exit.
  const snapshot = fileURLToPath(new URL(`../.wrangler-deploy-dev-${process.pid}.jsonc`, import.meta.url));
  process.on("exit", () => rmSync(snapshot, { force: true }));
  copyFileSync(configPath, snapshot);
  check(snapshot);
  await run(fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url)), [
    "deploy",
    "--env",
    "dev",
    "--config",
    snapshot,
  ]);
}
