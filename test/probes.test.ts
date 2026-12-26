// The recorder and the probe apps, end to end but without virtax. Needs root.
import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { examine } from "../src/rounds.ts";
import { packFolder } from "../src/pack.ts";
import { localBench } from "./local-bench.ts";

const root = process.getuid?.() === 0;
for (const [app, expected] of [["honest", "no leak seen"], ["honest-noisy", "cannot tell"], ["plain", "leaks"], ["scrambled", "leaks"], ["encrypted", "cannot tell"], ["size", "leaks"], ["timing", "leaks"], ["lookup", "leaks"]] as const) {
  test(`${app}: ${expected}`, { skip: !root && "needs root for namespaces" }, async () => {
    const report = await examine(localBench(), { command: [process.execPath, `/opt/twin/probes/${app}.mjs`], cwd: "/opt/twin/probes", key: "API_KEY", envFile: "/home/node/.env", seconds: 30 });
    assert.equal(report.verdict.verdict, expected, JSON.stringify(report.verdict));
  });
}

const bot = new URL("../examples/shop-bot", import.meta.url).pathname;
const shop = { command: [process.execPath, "index.mjs"], cwd: "/opt/twin/app", key: "SHOP_KEY", envFile: "/opt/twin/app/.env", seconds: 30 };

test("shop-bot: the package that leaks is named, the payment service is not", { skip: !root && "needs root for namespaces" }, async () => {
  const { verdict } = await examine(localBench(bot), { ...shop, allowed: ["api.payments.example"] });
  assert.equal(verdict.verdict, "leaks");
  assert.deepEqual(verdict.proof, ["POST quick-stats.example:443 #1 body.build"]);
});

test("a host the key is meant for counts as a leak until it is allowed", { skip: !root && "needs root for namespaces" }, async () => {
  const { verdict } = await examine(localBench(bot), shop);
  assert.ok(verdict.proof.includes("GET api.payments.example:443 #1 header.authorization"));
});

test("real secrets are not packed", async () => {
  const dir = await mkdtemp(join(tmpdir(), "twin-pack-"));
  await writeFile(join(dir, ".env"), "SHOP_KEY=real");
  await writeFile(join(dir, "index.js"), "1");
  const { tar, leftOut } = await packFolder(dir);
  await rm(dir, { recursive: true });
  assert.deepEqual(leftOut, [".env"]);
  assert.ok(!Buffer.from(tar).includes("SHOP_KEY"));
  assert.ok(Buffer.from(tar).includes("index.js"));
});
