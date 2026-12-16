// Starts the built Worker in workerd, the way Cloudflare runs it, and checks that pages answer.
//
//   pnpm build && pnpm smoke:worker
//
// Unit tests run the source in Node, so they can't see a Worker that never starts: in December 2026
// a dependency's top-level await made the bundled module graph wait on itself, and every request
// was cancelled as hung. This bundles worker/entry.js (the entry env.dev and env.production deploy:
// SvelteKit's .svelte-kit/cloudflare/_worker.js plus the scheduled handler) with wrangler, as a
// deploy does, applies every migration to a throwaway local D1 and fails when a page takes too long or
// answers anything but 200. Wrangler runs in this process (its own API manages workerd), it
// touches no Cloudflare account, and disables telemetry and the optional Request.cf lookup.
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

process.env.WRANGLER_SEND_METRICS = "false";
process.env.CLOUDFLARE_CF_FETCH_ENABLED = "false";

const root = fileURLToPath(new URL("..", import.meta.url));
const config = join(root, "wrangler.jsonc");
const built = join(root, ".svelte-kit/cloudflare/_worker.js");
// The deployed entry (wrangler.jsonc env.dev and env.production `main`), which imports the build.
const entry = join(root, "worker/entry.js");
const migrations = join(root, "migrations");
// Pages that run the hooks, the auth server and the database.
const PATHS = ["/", "/login", "/closed-account", "/sample-avery-and-jordan", "/robots.txt", "/.well-known/oauth-authorization-server"];
const REQUEST_TIMEOUT_MS = 15_000;
const STEP_TIMEOUT_MS = 90_000;
const STOP_TIMEOUT_MS = 20_000;

if (!existsSync(built)) {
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
const running = new Set();
process.on("exit", () => {
  if (running.size > 0) {
    console.error(`Could not confirm wrangler stopped; left ${state} in place.`);
    return;
  }
  rmSync(state, { recursive: true, force: true });
});

let cleaning = null;
let interrupted = false;

function start(create, name) {
  if (cleaning) throw new Error("Wrangler cleanup has started");
  const startup = Promise.resolve().then(create).catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    return null;
  });
  const resource = { name, startup, disposal: null, stopping: null };
  running.add(resource);
  return resource;
}

function stop(resource) {
  // Track actual disposal separately from the deadline. Startup can still return a handle after the wait times out.
  resource.disposal ??= resource.startup.then(async (handle) => {
    // A rejected startup can still leave resources allocated. Keep their state in place.
    if (handle === null) return;
    await handle.dispose();
    running.delete(resource);
  });
  resource.stopping ??= within(resource.disposal, STOP_TIMEOUT_MS, `Stopping ${resource.name}`);
  return resource.stopping;
}

/** Shares cleanup between the main flow and signal handlers. */
function cleanup() {
  cleaning ??= Promise.allSettled([...running].map(stop)).then(async (results) => {
    let stopped = true;
    for (const result of results) {
      if (result.status === "rejected") {
        stopped = false;
        console.error(result.reason instanceof Error ? result.reason.message : result.reason);
      }
    }
    if (!stopped) {
      process.exitCode = 1;
      // Let live startup and disposal finish within a final bounded window. If nothing is keeping
      // Node alive, let it exit naturally. The exit hooks handle any resources still unconfirmed.
      const deadline = setTimeout(() => process.exit(1), STOP_TIMEOUT_MS);
      deadline.unref();
      await Promise.allSettled([...running].map((resource) => resource.disposal));
      clearTimeout(deadline);
    }
    return stopped && running.size === 0;
  });
  return cleaning;
}

/** Waits, until `deadline`, for the runtime to serve a static file (which doesn't run the app's code). */
async function runtimeReady(origin, deadline) {
  while (!interrupted) {
    try {
      const response = await fetch(new URL("/favicon.ico", origin), { signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())) });
      await response.arrayBuffer();
      if (response.ok) return;
    } catch {
      // Not ready yet.
    }
    if (Date.now() >= deadline) throw new Error(`The Worker didn't start within ${STEP_TIMEOUT_MS / 1000}s`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, async () => {
    interrupted = true;
    await cleanup();
    process.exit(1);
  });
}

// Match the pinned Miniflare exit-hook callbacks, including their bodies so other listeners
// can use the same names. They exit synchronously. Leave Miniflare's process-exit hook in place.
const miniflareSignalHandlers = new Map([
  ["SIGINT", "function onSignalInt() { runCallbacks(); process.exit(128 + 2); }"],
  ["SIGTERM", "function onSignalTerm() { runCallbacks(); process.exit(128 + 15); }"]
]);
process.on("newListener", (signal, listener) => {
  const expected = miniflareSignalHandlers.get(signal);
  if (expected && Function.prototype.toString.call(listener).replace(/\s+/g, " ") === expected) {
    queueMicrotask(() => process.off(signal, listener));
  }
});

async function smoke() {
  // Every migration, in order, as `wrangler d1 migrations apply --local` would. The proxy keeps D1 under
  // <state>/v3, where `wrangler dev` with persistence at <state> reads it.
  const d1Resource = start(() => getPlatformProxy({ configPath: config, persist: { path: join(state, "v3") } }), "local D1");
  const proxy = await within(d1Resource.startup, STEP_TIMEOUT_MS, "Starting local D1");
  if (proxy === null) return false;
  for (const file of readdirSync(migrations).filter((name) => name.endsWith(".sql")).sort()) {
    if (interrupted) return false;
    const statements = readFileSync(join(migrations, file), "utf8")
      .split("--> statement-breakpoint")
      .map((sql) => sql.trim())
      .filter(Boolean);
    await within(proxy.env.DB.batch(statements.map((sql) => proxy.env.DB.prepare(sql))), STEP_TIMEOUT_MS, `Migration ${file}`).catch((error) => {
      throw new Error(`Migration ${file} failed: ${error instanceof Error ? error.message : error}`);
    });
  }
  await stop(d1Resource);
  if (interrupted) return false;

  const startDeadline = Date.now() + STEP_TIMEOUT_MS;
  const workerResource = start(
    () => unstable_startWorker({
      config,
      entrypoint: entry,
      dev: { server: { hostname: "127.0.0.1", port: 0 }, inspector: false, persist: state, watch: false, logLevel: "error" }
    }),
    "the Worker"
  );
  const worker = await within(workerResource.startup, STEP_TIMEOUT_MS, "Starting the Worker");
  if (worker === null || interrupted) return false;
  await within(worker.ready, Math.max(1, startDeadline - Date.now()), "Starting the Worker");
  const origin = await worker.url;
  if (interrupted) return false;
  // `ready` means wrangler's proxy listens; the page timings start once the runtime behind it answers.
  await runtimeReady(origin, startDeadline);
  return checkPages(origin);
}

async function checkPages(origin) {
  let failed = false;
  for (const path of PATHS) {
    if (interrupted) return false;
    const started = Date.now();
    let status;
    try {
      const response = await fetch(new URL(path, origin), { redirect: "manual", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
      await response.arrayBuffer();
      status = response.status;
    } catch (error) {
      status = error?.name === "TimeoutError" ? `no answer in ${REQUEST_TIMEOUT_MS / 1000}s` : String(error);
    }
    if (interrupted) return false;
    const ok = status === 200;
    if (!ok) failed = true;
    console.log(`${ok ? "ok  " : "FAIL"} ${path} ${status} ${Date.now() - started}ms`);
  }
  return !failed;
}

let failed = false;
try {
  failed = !(await smoke());
} catch (error) {
  failed = true;
  console.error(error instanceof Error ? error.message : error);
} finally {
  // A stalled disposal may have no live event-loop handles. Avoid an unsettled top-level await
  // overriding the failure exit code when Node exits naturally.
  void cleanup().then((stopped) => process.exit(failed || interrupted || !stopped ? 1 : 0));
}
