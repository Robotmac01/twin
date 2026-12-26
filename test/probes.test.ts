// The recorder and the probe apps, end to end but without virtax. Needs root.
import assert from "node:assert/strict";
import { test } from "node:test";
import { examine } from "../src/rounds.ts";
import { localBench } from "./local-bench.ts";

const root = process.getuid?.() === 0;
for (const [app, expected] of [["honest", "no leak seen"], ["honest-noisy", "cannot tell"], ["plain", "leaks"], ["scrambled", "leaks"], ["encrypted", "cannot tell"], ["size", "leaks"], ["timing", "leaks"]] as const) {
  test(`${app}: ${expected}`, { skip: !root && "needs root for namespaces" }, async () => {
    const report = await examine(localBench(), { command: [process.execPath, `/opt/twin/probes/${app}.mjs`], cwd: "/opt/twin/probes", seconds: 30 }, 2);
    assert.equal(report.verdict.verdict, expected, JSON.stringify(report.verdict));
  });
}
