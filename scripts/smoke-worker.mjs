// Starts the built Worker in workerd, the way Cloudflare runs it, and checks that pages answer.
//
//   pnpm build && pnpm smoke:worker
//
// Unit tests run the source in Node, so they can't see a Worker that never starts: in December 2026
// a dependency's top-level await made the bundled module graph wait on itself, and every request
// was cancelled as hung. This bundles .svelte-kit/cloudflare/_worker.js with wrangler (as a deploy
// does), applies every migration to a throwaway local D1 and fails when a page errors or takes too
// long. Wrangler runs in this process (its own API manages workerd), it touches no Cloudflare
// account, and its telemetry is off.
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

process.env.WRANGLER_SEND_METRICS = "false";

const root = fileURLToPath(new URL("..", import.meta.url));
const config = join(root, "wrangler.jsonc");
const entry = join(root, ".svelte-kit/cloudflare/_worker.js");
const migrations = join(root, "migrations");
// Pages that run the hooks, the auth server and the database.
const PATHS = ["/", "/login", "/sample-avery-and-jordan", "/.well-known/oauth-authorization-server"];
const REQUEST_TIMEOUT_MS = 15_000;
const STEP_TIMEOUT_MS = 90_000;

if (!existsSync(entry)) {
  console.error("No .svelte-kit/cloudflare/_worker.js: run `pnpm build` first.");
  process.exit(1);
}

const { getPlatformProxy, unstable_startWorker } = await import("wrangler");

/** Rejects when `promise` takes longer than `ms`. */
function within(promise, ms, what) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => (timer = setTimeout(() => reject(new Error(`${what} took over ${ms / 1000}s`)), ms)))
  ]).finally(() => clearTimeout(timer));
}

const state = mkdtempSync(join(tmpdir(), "deargather-smoke-"));
const running = [];
// Wrangler's own Ctrl-C handling may end the process first (stopping workerd itself); the state still goes.
process.on("exit", () => rmSync(state, { recursive: true, force: true }));

let cleaning = null;
/** Stops what was started and removes the temporary state, once; every caller waits for the same run. */
function cleanup() {
  cleaning ??= Promise.allSettled(running.map((handle) => within(handle.dispose(), 20_000, "Stopping wrangler"))).then(() =>
    rmSync(state, { recursive: true, force: true })
  );
  return cleaning;
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, async () => {
    await cleanup();
    process.exit(1);
  });
}

let failed = false;
try {
  // Every migration, in order, as `wrangler d1 migrations apply --local` would. The proxy keeps D1 under
  // <state>/v3, where `wrangler dev` with persistence at <state> reads it.
  const proxy = await within(getPlatformProxy({ configPath: config, persist: { path: join(state, "v3") } }), STEP_TIMEOUT_MS, "Starting local D1");
  running.push(proxy);
  for (const file of readdirSync(migrations).filter((name) => name.endsWith(".sql")).sort()) {
    const statements = readFileSync(join(migrations, file), "utf8")
      .split("--> statement-breakpoint")
      .map((sql) => sql.trim())
      .filter(Boolean);
    await within(proxy.env.DB.batch(statements.map((sql) => proxy.env.DB.prepare(sql))), STEP_TIMEOUT_MS, `Migration ${file}`);
  }
  await proxy.dispose();
  running.splice(running.indexOf(proxy), 1);

  const worker = await within(
    unstable_startWorker({
      config,
      entrypoint: entry,
      dev: { server: { hostname: "127.0.0.1", port: 0 }, inspector: false, persist: state, watch: false, logLevel: "error" }
    }),
    STEP_TIMEOUT_MS,
    "Starting the Worker"
  );
  running.push(worker);
  await within(worker.ready, STEP_TIMEOUT_MS, "Starting the Worker");
  const origin = await worker.url;

  for (const path of PATHS) {
    const started = Date.now();
    let status;
    try {
      const response = await fetch(new URL(path, origin), { redirect: "manual", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
      await response.arrayBuffer();
      status = response.status;
    } catch (error) {
      status = error?.name === "TimeoutError" ? `no answer in ${REQUEST_TIMEOUT_MS / 1000}s` : String(error);
    }
    const ok = typeof status === "number" && status < 500;
    if (!ok) failed = true;
    console.log(`${ok ? "ok  " : "FAIL"} ${path} ${status} ${Date.now() - started}ms`);
  }
} catch (error) {
  failed = true;
  console.error(error instanceof Error ? error.message : error);
} finally {
  await cleanup();
}
process.exit(failed ? 1 : 0);
