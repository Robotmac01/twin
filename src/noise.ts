/**
 * The first question Twin has to answer: are two copies of one virtax machine
 * alike enough that a third, with another secret, stands out?
 *
 *   node src/noise.ts [forked|booted]
 *
 * Runs every probe app on a real cluster and checks each verdict against what
 * the app is known to do. Writes results/noise-*.json and ends with 1 if any is wrong.
 */
import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { connect } from "virtax";
import { examine, type Report } from "./rounds.ts";
import { virtaxBench, type Start } from "./virtax-bench.ts";
import type { Verdict } from "./compare.ts";

const IMAGE = "docker.io/library/node:22-slim";
const EXPECTED: readonly (readonly [string, Verdict])[] = [
  ["honest", "no leak seen"],
  ["honest-noisy", "cannot tell"],
  ["plain", "leaks"],
  ["scrambled", "leaks"],
  ["encrypted", "cannot tell"],
  ["size", "leaks"],
  ["timing", "leaks"],
  ["lookup", "leaks"],
];
/** The honest apps run this many more times, to see how often Twin is wrong about them. */
const HONEST_AGAIN = Number(process.env["HONEST_AGAIN"] ?? 5);

const start = (process.argv[2] ?? "forked") as Start;
if (start !== "forked" && start !== "booted") throw new Error("say forked or booted");

const client = await connect();
const rows: { app: string; expected: Verdict; got: Verdict | "failed"; equal: string; proof: string[]; error?: string; report?: Report }[] = [];
const bench = await virtaxBench(client, IMAGE, start, console.log);
try {
  for (const [app, expected] of [...EXPECTED, ...Array.from({ length: HONEST_AGAIN }, () => EXPECTED.slice(0, 2)).flat()]) {
    try {
      const report = await examine(bench, { command: ["/usr/local/bin/node", `/opt/twin/probes/${app}.mjs`], cwd: "/opt/twin/probes", key: "API_KEY", envFile: "/home/node/.env", seconds: 60 });
      const equal = report.rounds.map((r) => `${r.comparison.equal}/${r.comparison.parts}`).join(", ");
      rows.push({ app, expected, got: report.verdict.verdict, equal, proof: report.verdict.proof, report });
    } catch (e) {
      rows.push({ app, expected, got: "failed", equal: "", proof: [], error: String(e) });
    }
    const last = rows.at(-1)!;
    console.log(`${last.got === last.expected ? "ok   " : "WRONG"} ${app}: ${last.got} (${last.equal}) ${last.proof[0] ?? last.error ?? ""}`);
  }
} finally {
  await bench.close();
  await client.close();
}

const median = (xs: number[]): number => xs.toSorted((a, b) => a - b)[Math.floor(xs.length / 2)] ?? NaN;
const steps = [...new Set(bench.timings.map((t) => t.step))].map((step) => {
  const ms = bench.timings.filter((t) => t.step === step).map((t) => t.ms);
  return `| ${step} | ${ms.length} | ${median(ms).toFixed(0)} ms | ${Math.max(...ms).toFixed(0)} ms |`;
});
const wrong = rows.filter((r) => r.got !== r.expected);
const summary = [
  `## Noise test: ${bench.name}`,
  "",
  `${rows.length - wrong.length} of ${rows.length} verdicts are right. Each round is 3 copies: 2 rounds, and 4 more when a leak is suspected.`,
  "",
  "| App | Expected | Got | Parts equal in all copies | First proof |",
  "|---|---|---|---|---|",
  ...rows.map((r) => `| ${r.app} | ${r.expected} | ${r.got} | ${r.equal} | ${r.proof[0] ?? r.error?.slice(0, 200).replaceAll("|", "/").replaceAll("\n", " ") ?? ""} |`),
  "",
  "| Step | Times | Median | Longest |",
  "|---|---|---|---|",
  ...steps,
  "",
].join("\n");

await mkdir("results", { recursive: true });
// What each copy sent is in the comparison already. The fake keys lose the start that makes them look like real ones.
const written = JSON.stringify({ start, image: IMAGE, at: new Date().toISOString(), rows, timings: bench.timings }, (k, v: unknown) => (k === "body" || k === "headers" ? undefined : v), 1);
await writeFile(`results/noise-${start}.json`, written.replaceAll("sk_live_", "fake_"));
if (process.env["GITHUB_STEP_SUMMARY"]) await appendFile(process.env["GITHUB_STEP_SUMMARY"], summary);
console.log(`\n${summary}`);
process.exitCode = wrong.length > 0 ? 1 : 0;
