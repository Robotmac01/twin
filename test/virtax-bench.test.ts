// The calls Twin makes, against the SDK's own in-memory control plane.
import assert from "node:assert/strict";
import { test } from "node:test";
import { connect } from "virtax";
import { control } from "virtax/testing";
import { virtaxBench } from "../src/virtax-bench.ts";

for (const start of ["forked", "booted"] as const) {
  test(`${start}: three copies without a network card, and nothing left behind`, async () => {
    const answer = JSON.stringify({ exit: 0, timedOut: false, ms: 1, output: "", events: [] });
    const fake = await control({ exec: (ran) => ({ code: 0, output: ran.command.includes("run") ? answer : "" }) });
    const client = await connect({ endpoint: "fake.test", apiKey: "test" });
    try {
      const bench = await virtaxBench(client, "docker.io/library/node:22-slim", start, () => {}, new Uint8Array(1024));
      const job = { command: ["true"], cwd: "/", seconds: 1 };
      const results = await bench.run([job, job, job]);
      assert.equal(results.length, 3);
      assert.equal(bench.timings.filter((t) => t.step === "copy until running").length, 3);
      for (const m of await client.machine.list()) assert.deepEqual(m.devices.filter((d) => d.kind === "net"), []);
      await bench.close();
      assert.deepEqual(await client.machine.list(), []);
      assert.deepEqual(await client.point.list(), []);
    } finally {
      await client.close();
      await fake.close();
    }
  });
}
