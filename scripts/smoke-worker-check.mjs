// Run with node --test scripts/smoke-worker-check.mjs.
import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

function smoke(t, scenario) {
  const root = mkdtempSync(join(tmpdir(), "deargather-smoke-fixture-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const folder of ["scripts", "node_modules/wrangler", ".svelte-kit/cloudflare", "migrations", "tmp"]) {
    mkdirSync(join(root, folder), { recursive: true });
  }
  copyFileSync(new URL("./smoke-worker.mjs", import.meta.url), join(root, "scripts/smoke-worker.mjs"));
  copyFileSync(new URL("./fixtures/smoke-wrangler.mjs", import.meta.url), join(root, "node_modules/wrangler/index.mjs"));
  writeFileSync(join(root, "node_modules/wrangler/package.json"), JSON.stringify({ exports: "./index.mjs" }));
  writeFileSync(join(root, ".svelte-kit/cloudflare/_worker.js"), "");
  writeFileSync(join(root, "migrations/0000_fixture.sql"), "CREATE TABLE fixture (id INTEGER PRIMARY KEY);");
  const child = spawnSync(process.execPath, ["scripts/smoke-worker.mjs"], {
    cwd: root,
    env: { TMPDIR: join(root, "tmp"), SMOKE_FIXTURE: scenario, WRANGLER_SEND_METRICS: "true", CLOUDFLARE_CF_FETCH_ENABLED: "true" },
    encoding: "utf8",
    // This child uses only the in-process fixture. Its SIGTERM handler could delay the test timeout.
    killSignal: "SIGKILL",
    timeout: 5_000
  });
  assert.ifError(child.error);
  assert.equal(child.signal, null);
  const state = readdirSync(join(root, "tmp"));
  return { ...child, state, tmp: join(root, "tmp") };
}

for (const [scenario, code, stdout] of [
  ["success", 0, /ok\s+\/login 200/],
  ["bad-page", 1, /FAIL \/login 500/],
  ["d1-late-start", 1, /dispose D1/],
  ["interrupt-start", 1, /dispose D1/],
  ["interrupt-dispose", 1, /dispose D1/],
  ["interrupt-worker-dispose", 1, /dispose Worker/]
]) {
  test(`${scenario} removes state after confirmed shutdown`, (t) => {
    const child = smoke(t, scenario);
    assert.equal(child.status, code, child.stderr);
    assert.match(child.stdout, stdout);
    assert.equal(child.stdout.match(/dispose D1/g)?.length, 1);
    if (scenario === "d1-late-start") {
      assert.match(child.stderr, /Starting local D1 took over/);
      assert.match(child.stderr, /Stopping local D1 took over/);
      assert.doesNotMatch(child.stderr, /Could not confirm wrangler stopped/);
    }
    if (scenario === "d1-late-start" || scenario === "interrupt-start") assert.doesNotMatch(child.stdout, /migrate D1/);
    if (scenario === "interrupt-start") assert.match(child.stdout, /unrelated SIGINT handler ran/);
    if (scenario === "d1-late-start" || scenario === "interrupt-start" || scenario === "interrupt-dispose") {
      assert.doesNotMatch(child.stdout, /start Worker/);
    }
    if (scenario === "interrupt-worker-dispose") assert.match(child.stdout, /ok\s+\/login 200/);
    assert.deepEqual(child.state, []);
  });
}

for (const [scenario, error, disposals] of [
  ["d1-start-timeout", /Starting local D1 took over/, 0],
  ["d1-start-failure", /synthetic startup failure/, 0],
  ["d1-late-start-failure", /Starting local D1 took over/, 0],
  ["d1-stop-timeout", /Stopping local D1 took over/, 1],
  ["d1-stop-failure", /synthetic stop failure/, 1],
  ["worker-start-timeout", /Starting the Worker took over/, 1],
  ["worker-ready-timeout", /Stopping the Worker took over/, 1]
]) {
  test(`${scenario} preserves the state with an unconfirmed stop`, (t) => {
    const child = smoke(t, scenario);
    assert.equal(child.status, 1, child.stderr);
    assert.match(child.stderr, error);
    assert.match(child.stderr, /Could not confirm wrangler stopped/);
    assert.equal((child.stdout.match(/dispose D1/g) ?? []).length, disposals);
    if (scenario === "d1-start-failure" || scenario === "d1-late-start-failure") {
      assert.equal(child.stderr.match(/synthetic startup failure/g)?.length, 1);
      assert.doesNotMatch(child.stdout, /start Worker/);
    }
    if (scenario === "worker-start-timeout") assert.doesNotMatch(child.stdout, /Worker startup still live/);
    if (scenario === "worker-ready-timeout") {
      assert.match(child.stderr, /Starting the Worker took over/);
      assert.equal(child.stdout.match(/dispose Worker/g)?.length, 1);
    }
    assert.equal(child.state.length, 1);
    assert.equal(readFileSync(join(child.tmp, child.state[0], "v3", "fixture-state"), "utf8"), "synthetic D1 state");
    if (scenario === "worker-start-timeout" || scenario === "worker-ready-timeout") {
      assert.equal(readFileSync(join(child.tmp, child.state[0], "fixture-worker-state"), "utf8"), "synthetic Worker state");
    }
  });
}
