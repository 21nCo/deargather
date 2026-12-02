// Starts the built Worker in workerd, the way Cloudflare runs it, and checks that pages answer.
//
//   pnpm build && pnpm smoke:worker
//
// Unit tests run the source in Node, so they can't see a Worker that never starts: in December 2026
// a dependency's top-level await made the bundled module graph wait on itself, and every request
// was cancelled as hung. This bundles .svelte-kit/cloudflare/_worker.js with wrangler (as a deploy
// does), applies every migration to a throwaway local D1 and fails when a page errors or takes too
// long. It touches no Cloudflare account, and wrangler's telemetry is off.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const wrangler = join(root, "node_modules/wrangler/bin/wrangler.js");
const entry = ".svelte-kit/cloudflare/_worker.js";
// Pages that run the hooks, the auth server and the database.
const PATHS = ["/", "/login", "/sample-avery-and-jordan", "/.well-known/oauth-authorization-server"];
const REQUEST_TIMEOUT_MS = 15_000;
const STEP_TIMEOUT_MS = 90_000;
// Wrangler's usage telemetry stays off, so the script makes no call to Cloudflare at all.
const childEnv = { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" };

if (!existsSync(join(root, entry))) {
  console.error(`No ${entry}: run \`pnpm build\` first.`);
  process.exit(1);
}

const state = mkdtempSync(join(tmpdir(), "deargather-smoke-"));
/** Running wrangler processes. Each leads its own process group, so stopping one stops workerd with it. */
const children = new Set();

function start(args, onOutput) {
  const child = spawn(process.execPath, [wrangler, ...args], { cwd: root, env: childEnv, detached: true });
  children.add(child);
  child.on("exit", () => children.delete(child));
  child.stdout.on("data", (chunk) => onOutput(String(chunk)));
  child.stderr.on("data", (chunk) => onOutput(String(chunk)));
  return child;
}

function signalGroup(child, signal) {
  try {
    process.kill(-child.pid, signal);
  } catch {
    // The group is already gone.
  }
}

/** Stops every wrangler process group (SIGTERM, then SIGKILL after 10 s) and waits for the leaders to exit. */
async function stopAll() {
  await Promise.all(
    [...children].map(async (child) => {
      const exited = child.exitCode !== null || child.signalCode !== null ? Promise.resolve() : new Promise((resolve) => child.once("exit", resolve));
      signalGroup(child, "SIGTERM");
      const timer = setTimeout(() => signalGroup(child, "SIGKILL"), 10_000);
      await exited;
      clearTimeout(timer);
      // Anything left in the group (workerd) goes too.
      signalGroup(child, "SIGKILL");
    })
  );
}

let cleaning = null;
/** Stops wrangler and removes the temporary state, once; every caller waits for the same run. */
function cleanup() {
  cleaning ??= stopAll().then(() => rmSync(state, { recursive: true, force: true }));
  return cleaning;
}

// Ctrl-C or SIGTERM stops wrangler and removes the temporary state before exiting.
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, async () => {
    await cleanup();
    process.exit(1);
  });
}

function run(args) {
  return new Promise((resolve, reject) => {
    let output = "";
    const child = start(args, (text) => (output += text));
    const timer = setTimeout(() => {
      signalGroup(child, "SIGKILL");
      reject(new Error(`wrangler ${args.slice(0, 3).join(" ")} took over ${STEP_TIMEOUT_MS / 1000}s:\n${output}`));
    }, STEP_TIMEOUT_MS);
    child.on("error", reject);
    child.on("exit", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(output);
      else reject(new Error(`wrangler ${args.slice(0, 3).join(" ")} failed:\n${output}`));
    });
  });
}

/** Starts `wrangler dev` on a port it picks itself and resolves with the address it reports. */
function startServer(onOutput) {
  return new Promise((resolve, reject) => {
    let output = "";
    const server = start(
      ["dev", entry, "--ip", "127.0.0.1", "--port", "0", "--persist-to", state, "--show-interactive-dev-session=false"],
      (text) => {
        output += text;
        onOutput(text);
        const ready = output.match(/Ready on (http:\/\/[^\s]+)/);
        if (ready) {
          clearTimeout(timer);
          resolve(ready[1].replace(/\/$/, ""));
        }
      }
    );
    const timer = setTimeout(() => reject(new Error(`wrangler dev did not start within ${STEP_TIMEOUT_MS / 1000}s:\n${output}`)), STEP_TIMEOUT_MS);
    server.on("exit", () => {
      clearTimeout(timer);
      reject(new Error(`wrangler dev exited early:\n${output}`));
    });
  });
}

let log = "";
let failed = false;
try {
  await run(["d1", "migrations", "apply", "DB", "--local", "--persist-to", state]);
  const origin = await startServer((text) => (log += text));

  for (const path of PATHS) {
    const started = Date.now();
    let status;
    try {
      const response = await fetch(`${origin}${path}`, { redirect: "manual", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
      await response.arrayBuffer();
      status = response.status;
    } catch (error) {
      status = error?.name === "TimeoutError" ? `no answer in ${REQUEST_TIMEOUT_MS / 1000}s` : String(error);
    }
    const ok = typeof status === "number" && status < 500;
    if (!ok) failed = true;
    console.log(`${ok ? "ok  " : "FAIL"} ${path} ${status} ${Date.now() - started}ms`);
  }
  if (/code had hung/.test(log)) {
    failed = true;
    console.error("workerd cancelled a request as hung.");
  }
  if (failed) console.error(`\nwrangler dev output:\n${log}`);
} catch (error) {
  failed = true;
  console.error(error instanceof Error ? error.message : error);
} finally {
  await cleanup();
}
process.exit(failed ? 1 : 0);
