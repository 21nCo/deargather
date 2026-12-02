// Starts the built Worker in workerd, the way Cloudflare runs it, and checks that pages answer.
//
//   pnpm build && pnpm smoke:worker
//
// Unit tests run the source in Node, so they can't see a Worker that never starts: in December 2026
// a dependency's top-level await made the bundled module graph wait on itself, and every request
// was cancelled as hung. This bundles .svelte-kit/cloudflare/_worker.js with wrangler (as a deploy
// does), applies every migration to a throwaway local D1 and fails when a page errors or takes too
// long. It touches no Cloudflare account, and wrangler's telemetry is off.
import { execFileSync, spawn } from "node:child_process";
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

// It stops wrangler and workerd through their process group, which Windows doesn't have. CI runs on Linux and
// deploys are made from macOS.
if (process.platform === "win32") {
  console.error("smoke:worker runs on macOS and Linux only.");
  process.exit(1);
}

if (!existsSync(join(root, entry))) {
  console.error(`No ${entry}: run \`pnpm build\` first.`);
  process.exit(1);
}

const state = mkdtempSync(join(tmpdir(), "deargather-smoke-"));
/**
 * Wrangler processes whose group may still run. Each leads its own process group, so stopping one stops workerd
 * with it. A group is kept after its leader exits (it may outlive it) and dropped once it is confirmed gone, so a
 * reused group id is never signalled.
 */
const children = new Set();
/** Set at once by Ctrl-C or SIGTERM, so no step starts after cleanup has begun. */
let cancelled = false;

/** Starts wrangler; `onExit(code, error)` runs once, on exit or when it couldn't be started. */
function start(args, { onOutput, onMessage, onExit }) {
  if (cancelled) throw new Error("Cancelled.");
  const child = spawn(process.execPath, [wrangler, ...args], {
    cwd: root,
    env: childEnv,
    detached: true,
    stdio: ["ignore", "pipe", "pipe", "ipc"]
  });
  children.add(child);
  child.closed = new Promise((resolve) => child.once("close", resolve));
  let done = false;
  const finish = (code, error) => {
    if (done) return;
    done = true;
    onExit(code, error);
  };
  child.on("error", (error) => finish(null, error));
  child.on("exit", (code) => {
    // Retire the group at once if nothing of it is left, so its id is never signalled after it could be reused.
    if (!treeAlive(child)) children.delete(child);
    finish(code, null);
  });
  child.on("message", (message) => onMessage?.(message));
  child.stdout.on("data", (chunk) => onOutput(String(chunk)));
  child.stderr.on("data", (chunk) => onOutput(String(chunk)));
  return child;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Whether this wrangler process group still runs: the group exists and one of its members is a process from this
 * checkout (wrangler or workerd under node_modules). A group whose id was reused by something else counts as gone.
 */
function treeAlive(child) {
  if (!child.pid) return false;
  try {
    process.kill(-child.pid, 0);
  } catch (error) {
    if (error?.code === "ESRCH") return false;
  }
  try {
    const listing = execFileSync("ps", ["-A", "-o", "pgid=", "-o", "command="], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
    return listing.split("\n").some((line) => {
      const match = line.trim().match(/^(\d+)\s+(.*)$/);
      return match !== null && Number(match[1]) === child.pid && match[2].includes(root);
    });
  } catch {
    // Without a process listing, ownership can't be confirmed: treat the group as still running.
    return true;
  }
}

/** Signals the whole process group, only while it is confirmed to be ours. */
function stopTree(child, force) {
  if (!children.has(child) || !child.pid) return;
  if (!treeAlive(child)) {
    children.delete(child);
    return;
  }
  try {
    process.kill(-child.pid, force ? "SIGKILL" : "SIGTERM");
  } catch {
    // The group is already gone.
  }
}

/** Waits up to `ms` for the tree to be gone; true when it is. */
async function gone(child, ms) {
  const deadline = Date.now() + ms;
  while (treeAlive(child)) {
    if (Date.now() >= deadline) return false;
    await sleep(100);
  }
  children.delete(child);
  // Output pipes are drained before the state goes.
  await Promise.race([child.closed, sleep(2_000)]);
  return true;
}

/**
 * Stops every wrangler process group: gracefully, then forcibly after 10 s. True only when every tree is confirmed
 * gone within 20 s.
 */
async function stopAll() {
  const results = await Promise.all(
    [...children].map(async (child) => {
      stopTree(child, false);
      if (await gone(child, 10_000)) return true;
      stopTree(child, true);
      return gone(child, 10_000);
    })
  );
  return results.every(Boolean);
}

let cleaning = null;
/**
 * Stops wrangler and removes the temporary state, once; every caller waits for the same run. Resolves false (keeping
 * the state for inspection) when wrangler couldn't be confirmed stopped.
 */
function cleanup() {
  cleaning ??= stopAll().then((stopped) => {
    if (stopped) rmSync(state, { recursive: true, force: true });
    else console.error(`Could not confirm wrangler stopped; left ${state} in place.`);
    return stopped;
  });
  return cleaning;
}

// Ctrl-C or SIGTERM stops wrangler and removes the temporary state before exiting.
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, async () => {
    cancelled = true;
    await cleanup();
    process.exit(1);
  });
}

function run(args) {
  return new Promise((resolve, reject) => {
    let output = "";
    let timer;
    const child = start(args, {
      onOutput: (text) => (output += text),
      onExit: async (code, error) => {
        clearTimeout(timer);
        // Retire the step's group at once if it is gone; stop anything it left running (a group id can't be reused
        // while a member is alive).
        let stopped = await gone(child, 0);
        if (!stopped) {
          stopTree(child, false);
          stopped = await gone(child, 10_000);
          if (!stopped) {
            stopTree(child, true);
            stopped = await gone(child, 10_000);
          }
        }
        if (!stopped) reject(new Error(`wrangler ${args.slice(0, 3).join(" ")} left processes running that could not be stopped.`));
        else if (code === 0) resolve(output);
        else reject(new Error(`wrangler ${args.slice(0, 3).join(" ")} failed${error ? ` to start: ${error.message}` : ""}:\n${output}`));
      }
    });
    timer = setTimeout(() => {
      stopTree(child, true);
      reject(new Error(`wrangler ${args.slice(0, 3).join(" ")} took over ${STEP_TIMEOUT_MS / 1000}s:\n${output}`));
    }, STEP_TIMEOUT_MS);
  });
}

let startDeadline = 0;

async function waitForRuntime(origin) {
  while (Date.now() < startDeadline) {
    try {
      const response = await fetch(`${origin}/robots.txt`, { signal: AbortSignal.timeout(Math.max(1, startDeadline - Date.now())) });
      await response.arrayBuffer();
      if (response.ok) return;
    } catch {
      // Not ready yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("not ready");
}

/** Starts `wrangler dev` on a port it picks itself and resolves with the address it reports over IPC once ready. */
function startServer(onOutput) {
  return new Promise((resolve, reject) => {
    let output = "";
    let timer;
    startDeadline = Date.now() + STEP_TIMEOUT_MS;
    start(["dev", entry, "--ip", "127.0.0.1", "--port", "0", "--persist-to", state, "--show-interactive-dev-session=false"], {
      onOutput: (text) => {
        output += text;
        onOutput(text);
      },
      onMessage: (message) => {
        let ready;
        try {
          ready = JSON.parse(String(message));
        } catch {
          return;
        }
        if (ready?.event !== "DEV_SERVER_READY" || !Number.isInteger(ready.port)) return;
        const origin = `http://127.0.0.1:${ready.port}`;
        // The proxy is listening; wait until the runtime behind it serves a static file (which doesn't run the
        // app's code, so a hang there is still caught by the page checks below).
        waitForRuntime(origin).then(
          () => {
            clearTimeout(timer);
            resolve(origin);
          },
          () => undefined
        );
      },
      onExit: (code, error) => {
        clearTimeout(timer);
        reject(new Error(`wrangler dev ${error ? `failed to start: ${error.message}` : "exited early"}:\n${output}`));
      }
    });
    timer = setTimeout(() => reject(new Error(`wrangler dev did not start within ${STEP_TIMEOUT_MS / 1000}s:\n${output}`)), STEP_TIMEOUT_MS);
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
  if (!(await cleanup())) failed = true;
}
process.exit(failed ? 1 : 0);
