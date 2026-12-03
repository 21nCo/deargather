import { strict as assert } from "node:assert";
import { mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

assert.equal(process.env.WRANGLER_SEND_METRICS, "false");
assert.equal(process.env.CLOUDFLARE_CF_FETCH_ENABLED, "false");

const scenario = process.env.SMOKE_FIXTURE;
const never = new Promise(() => {});
const setTimer = globalThis.setTimeout;
const fixtureMs = new Map([[90_000, 300], [20_000, 200]]);
globalThis.setTimeout = (callback, ms, ...args) => setTimer(callback, fixtureMs.get(ms) ?? ms, ...args);

globalThis.fetch = async (url) => {
  assert.equal(url.origin, "http://127.0.0.1");
  return new Response("synthetic smoke response", { status: scenario === "bad-page" && url.pathname === "/login" ? 500 : 200 });
};

export async function getPlatformProxy({ persist: { path } }) {
  mkdirSync(path);
  writeFileSync(`${path}/fixture-state`, "synthetic D1 state");
  if (scenario === "d1-start-timeout") return never;
  if (scenario === "interrupt-start") {
    process.on("SIGINT", function onSignalInt() { process.exit(130); });
    process.kill(process.pid, "SIGINT");
    await delay(25);
  }
  return {
    env: { DB: { batch: async () => {}, prepare: (sql) => sql } },
    dispose() {
      console.log("dispose D1");
      if (scenario === "d1-stop-failure") throw new Error("synthetic stop failure");
      if (scenario === "d1-stop-timeout") return never;
      if (scenario === "interrupt-dispose") {
        process.on("SIGTERM", function onSignalTerm() { process.exit(143); });
        process.kill(process.pid, "SIGTERM");
        return delay(25);
      }
    }
  };
}

export async function unstable_startWorker() {
  console.log("start Worker");
  if (scenario === "worker-start-timeout") return never;
  return {
    ready: scenario === "worker-ready-timeout" ? never : Promise.resolve(),
    url: "http://127.0.0.1",
    dispose() { console.log("dispose Worker"); }
  };
}
