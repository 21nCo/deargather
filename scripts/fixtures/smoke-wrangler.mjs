import { strict as assert } from "node:assert";
import { mkdirSync, writeFileSync } from "node:fs";

assert.equal(process.env.WRANGLER_SEND_METRICS, "false");
assert.equal(process.env.CLOUDFLARE_CF_FETCH_ENABLED, "false");

const scenario = process.env.SMOKE_FIXTURE;
const never = new Promise(() => {});
const setTimer = globalThis.setTimeout;
let releaseLateD1;
// The remaining Worker readiness budget may already have lost a few milliseconds.
globalThis.setTimeout = (callback, ms, ...args) => setTimer(() => {
  callback(...args);
  if (ms === 20_000 && releaseLateD1) {
    // Deliver the handle one event-loop turn after the first shutdown deadline.
    setImmediate(releaseLateD1);
    releaseLateD1 = undefined;
  }
}, ms >= 60_000 ? 300 : ms === 20_000 ? 200 : ms);

globalThis.fetch = async (url) => {
  assert.equal(url.origin, "http://127.0.0.1");
  return new Response("synthetic smoke response", { status: scenario === "bad-page" && url.pathname === "/login" ? 500 : 200 });
};

function interrupt(signal) {
  return new Promise((resolve) => {
    process.once(signal, resolve);
    process.kill(process.pid, signal);
  });
}

export async function getPlatformProxy({ persist: { path } }) {
  mkdirSync(path);
  writeFileSync(`${path}/fixture-state`, "synthetic D1 state");
  if (scenario === "d1-start-timeout") return never;
  if (scenario === "d1-late-start") {
    await new Promise((resolve) => { releaseLateD1 = resolve; });
  }
  if (scenario === "interrupt-start") {
    process.on("SIGINT", function onSignalInt() { process.exit(130); });
    await interrupt("SIGINT");
  }
  return {
    env: { DB: { batch: async () => console.log("migrate D1"), prepare: (sql) => sql } },
    dispose() {
      console.log("dispose D1");
      if (scenario === "d1-stop-failure") throw new Error("synthetic stop failure");
      if (scenario === "d1-stop-timeout") return never;
      if (scenario === "interrupt-dispose") {
        process.on("SIGTERM", function onSignalTerm() { process.exit(143); });
        return interrupt("SIGTERM");
      }
    }
  };
}

export async function unstable_startWorker() {
  console.log("start Worker");
  if (scenario === "worker-start-timeout") {
    // Simulate a stuck startup that keeps the process alive past both shutdown waits.
    setTimer(() => console.log("Worker startup still live"), 2_000);
    return never;
  }
  const ready = scenario === "worker-ready-timeout" ? never : Promise.resolve();
  return {
    ready,
    url: "http://127.0.0.1",
    dispose() {
      console.log("dispose Worker");
      // Wrangler waits for proxy readiness before teardown.
      return ready.then(() => {
        if (scenario === "interrupt-worker-dispose") return interrupt("SIGTERM");
      });
    }
  };
}
