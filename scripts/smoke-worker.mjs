// Starts the built Worker in workerd, the way Cloudflare runs it, and checks that pages answer.
//
//   pnpm build && pnpm smoke:worker
//
// Unit tests run the source in Node, so they can't see a Worker that never starts: in December 2026
// a dependency's top-level await made the bundled module graph wait on itself, and every request
// was cancelled as hung. This bundles .svelte-kit/cloudflare/_worker.js with wrangler (as a deploy
// does), applies every migration to a throwaway local D1 and fails when a page errors or takes too
// long. Nothing here reaches a remote account.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const wrangler = join(root, "node_modules/wrangler/bin/wrangler.js");
const entry = ".svelte-kit/cloudflare/_worker.js";
// Pages that run the hooks, the auth server and the database.
const PATHS = ["/", "/login", "/sample-avery-and-jordan", "/.well-known/oauth-authorization-server"];
const REQUEST_TIMEOUT_MS = 15_000;
const START_TIMEOUT_MS = 90_000;

if (!existsSync(join(root, entry))) {
  console.error(`No ${entry}: run \`pnpm build\` first.`);
  process.exit(1);
}

const state = mkdtempSync(join(tmpdir(), "deargather-smoke-"));
let server = null;
let log = "";

function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [wrangler, ...args], { cwd: root, env: { ...process.env, CI: "1" } });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve(output) : reject(new Error(`wrangler ${args[0]} failed:\n${output}`))));
  });
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

async function stop() {
  if (!server || server.exitCode !== null || server.signalCode !== null) return;
  const exited = new Promise((resolve) => server.once("exit", resolve));
  server.kill("SIGTERM");
  const timer = setTimeout(() => server.kill("SIGKILL"), 10_000);
  await exited;
  clearTimeout(timer);
}

async function waitUntilListening(origin) {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`wrangler dev exited early:\n${log}`);
    try {
      await fetch(`${origin}/robots.txt`, { signal: AbortSignal.timeout(2_000) });
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw new Error(`wrangler dev did not start within ${START_TIMEOUT_MS / 1000}s:\n${log}`);
}

let failed = false;
try {
  await run(["d1", "migrations", "apply", "DB", "--local", "--persist-to", state]);
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  server = spawn(
    process.execPath,
    [wrangler, "dev", entry, "--ip", "127.0.0.1", "--port", String(port), "--persist-to", state, "--show-interactive-dev-session=false"],
    { cwd: root, env: { ...process.env, CI: "1" } }
  );
  server.stdout.on("data", (chunk) => (log += chunk));
  server.stderr.on("data", (chunk) => (log += chunk));
  await waitUntilListening(origin);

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
  await stop();
  rmSync(state, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
