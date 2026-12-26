/** Checks one app: `node src/cli.ts FOLDER --key NAME -- COMMAND`. Ends with 0, 1 for a leak, 2 for cannot tell, 3 for a failure. */
import { appendFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { connect } from "virtax";
import { packFolder } from "./pack.ts";
import { examine, type Report } from "./rounds.ts";
import { virtaxBench } from "./virtax-bench.ts";

const USAGE = `Twin finds out whether an app leaks a key.

  node src/cli.ts FOLDER --key NAME [options] -- COMMAND

  --key NAME       the variable your app reads its key from, such as STRIPE_KEY
  --allow HOST     a host the key is meant for, such as api.stripe.com; can be repeated
  --prefix TEXT    what the key starts with (sk_live_)
  --image IMAGE    the container image to run in (docker.io/library/node:22-slim)
  --seconds N      how long one run may take (60)
  --json FILE      also write the full report there

Your .env files stay here. The app only ever gets fake keys.
Your app has to end by itself, so give a command that does its work once.`;

/** What to tell the user about a report. */
function describe(report: Report, key: string): string[] {
  const { verdict, proof, unknown } = report.verdict;
  if (verdict === "no leak seen") return [`No leak seen. Nothing it sent depends on ${key}.`, "It can still leak later, or when it notices a test."];
  if (verdict === "cannot tell") return [`Cannot tell. These differ even between two copies with the same ${key}:`, ...unknown.slice(0, 8).map((w) => `  ${w}`)];
  const saw = report.rounds[0]!.comparison.differences;
  const short = (v: string | null): string => (v === null ? "nothing" : v.length > 44 ? `${v.slice(0, 44)}...` : v);
  return [
    `Leaks. What it sends depends on ${key}, in ${report.rounds.length} of ${report.rounds.length} rounds:`,
    ...proof.slice(0, 8).flatMap((where) => {
      const d = saw.find((x) => x.where === where);
      return [`  ${where}`, ...(d ? [`    copy 1, key A: ${short(d.saw[0])}`, `    copy 2, key A: ${short(d.saw[1])}`, `    copy 3, key B: ${short(d.saw[2])}`] : [])];
    }),
  ];
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { key: { type: "string" }, allow: { type: "string", multiple: true }, prefix: { type: "string" }, image: { type: "string", default: "docker.io/library/node:22-slim" }, seconds: { type: "string", default: "60" }, json: { type: "string" }, help: { type: "boolean", short: "h" } },
  });
  const [folder, ...command] = positionals;
  if (values.help) return console.log(USAGE), 0;
  const seconds = Number(values.seconds);
  if (!folder || command.length === 0 || !/^[A-Za-z_]\w*$/.test(values.key ?? "") || !(seconds > 0)) return console.error(USAGE), 3;
  const key = values.key!;
  const { tar, leftOut } = await packFolder(resolve(folder));
  if (leftOut.length > 0) console.log(`left out: ${leftOut.slice(0, 6).join(", ")}${leftOut.length > 6 ? ` and ${leftOut.length - 6} more` : ""}`);

  const client = await connect();
  try {
    const bench = await virtaxBench(client, values.image, "forked", console.log, tar);
    try {
      console.log("running it in copies");
      // `node` alone is looked up in the machine, as a shell would.
      const report = await examine(bench, { command: ["/usr/bin/env", ...command], cwd: "/app", key, envFile: "/app/.env", prefix: values.prefix, seconds, allowed: values.allow?.flatMap((a) => a.split(/[\s,]+/).filter(Boolean)) });
      const lines = describe(report, key);
      console.log(`\n${lines.join("\n")}`);
      if (values.json) await writeFile(values.json, JSON.stringify(report, null, 1));
      if (process.env["GITHUB_STEP_SUMMARY"]) await appendFile(process.env["GITHUB_STEP_SUMMARY"], `## Twin: ${report.verdict.verdict}\n\n\`\`\`\n${lines.join("\n")}\n\`\`\`\n`);
      if (process.env["GITHUB_OUTPUT"]) await appendFile(process.env["GITHUB_OUTPUT"], `verdict=${report.verdict.verdict}\n`);
      return { "no leak seen": 0, leaks: 1, "cannot tell": 2 }[report.verdict.verdict];
    } finally {
      await bench.close();
    }
  } finally {
    await client.close();
  }
}

process.exitCode = await main().catch((e: unknown) => {
  console.error(`twin: ${e instanceof Error ? e.message : String(e)}`);
  return 3;
});
