/**
 * Real packages from npm, on real virtax: `node src/real.ts`. Published leaks have to be found in the last version
 * that has them and be gone in the first that does not. What the others do is written down as found.
 */
import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { hostOf, type Verdict } from "./compare.ts";
import { packFolder } from "./pack.ts";
import { examine, type Report } from "./rounds.ts";
import type { Answer, Bench } from "./types.ts";

export interface Case {
  group: "Published leaks" | "SDKs" | "Error reporters";
  name: string;
  command: string[];
  allowed: string[];
  answers?: Record<string, Answer>;
  advisory?: string;
  /** The place an advisory is about, and whether this version should send the key there. */
  place?: string;
  there?: boolean;
}

const away = (host: string): Record<string, Answer> => ({ [host]: { status: 302, location: "https://elsewhere.example/" } });
const leak = (name: string, versions: [string, string], advisory: string, app: string, place: string, allowed: string[], answers: Record<string, Answer> = {}): Case[] =>
  (["leaky", "fixed"] as const).map((which, i) => ({ group: "Published leaks", name: `${name} ${versions[i]}`, command: ["node", "cve.mjs", app, which], allowed, answers, advisory, place, there: which === "leaky" }));
const sdk = (name: string, app: string, host: string): Case[] =>
  [200, 401].map((status) => ({ group: "SDKs", name: `${name}, ${status === 200 ? "key accepted" : "key refused"}`, command: ["node", "sdk.mjs", app], allowed: [host], answers: { [host]: { status } } }));
const reporter = (name: string, app: string): Case =>
  ({ group: "Error reporters", name, command: ["node", "report.mjs", app], allowed: ["api.payments.example"], answers: { "api.payments.example": { status: 401 } } });

export const CASES: Case[] = [
  ...leak("node-fetch", ["2.6.6", "2.6.7"], "CVE-2022-0235", "node-fetch", "GET elsewhere.example:443 #1 header.authorization", ["api.shop.example"], away("api.shop.example")),
  ...leak("follow-redirects", ["1.14.6", "1.14.7"], "CVE-2022-0155", "follow-redirects", "GET elsewhere.example:443 #1 header.cookie", ["api.shop.example"], away("api.shop.example")),
  ...leak("axios", ["1.15.2", "1.16.0"], "CVE-2026-44486", "axios", "GET api.shop.example:443 #1 header.proxy-authorization", ["proxy.shop.example"], { "proxy.shop.example": { status: 302, location: "https://api.shop.example/report" } }),
  ...leak("@sentry/node", ["10.26.0", "10.27.0"], "CVE-2025-65944", "sentry", ".trace.data.http.request.header.authorization", []),
  ...sdk("stripe 23.4.0", "stripe", "api.stripe.com"),
  ...sdk("openai 7.82.1", "openai", "api.openai.com"),
  ...sdk("@anthropic-ai/sdk 1.25.0", "anthropic", "api.anthropic.com"),
  ...sdk("@slack/web-api 8.10.0", "slack", "slack.com"),
  ...sdk("resend 6.51.2", "resend", "api.resend.com"),
  ...sdk("@sendgrid/mail 8.1.6", "sendgrid", "api.sendgrid.com"),
  ...sdk("@octokit/rest 22.0.1", "octokit", "api.github.com"),
  reporter("axios error to @sentry/node 11.29.0", "sentry"),
  reporter("axios error to @sentry/node 11.29.0 with extraErrorData", "sentry-extra"),
  reporter("axios error to posthog-node 6.13.5", "posthog"),
  reporter("axios error to rollbar 4.2.1", "rollbar"),
  reporter("axios error to @bugsnag/js 9.1.0", "bugsnag"),
  reporter("axios error to a log service with pino 10.4.0", "pino"),
];

export type Row = Omit<Case, "command"> & { got: Verdict | "failed"; proof: string[]; unknown: string[]; error?: string; report?: Report };

/** Whether Twin is wrong about something an advisory settles. */
export const wrong = (r: Row): boolean => r.got === "failed" || (r.place !== undefined && r.proof.some((p) => p.endsWith(r.place!)) !== r.there);

export async function runCases(bench: Bench, cwd: string, cases: readonly Case[], node = "/usr/local/bin/node"): Promise<Row[]> {
  const rows: Row[] = [];
  for (const { command, ...about } of cases) {
    let row: Row;
    try {
      const report = await examine(bench, { command: [node, ...command.slice(1)], cwd, key: "APP_KEY", envFile: `${cwd}/.env`, seconds: 60, allowed: about.allowed, answers: about.answers });
      // An app that never sent its key anywhere would look clean too.
      const used = report.rounds.every((r) => r.comparison.differences.some((d) => d.why === "secret" && (about.allowed.length === 0 || about.allowed.includes(hostOf(d.where)))));
      if (!used) throw new Error(`the app did not use its key: ${report.rounds[0]!.results[0]!.output.slice(-300)}`);
      row = { ...about, got: report.verdict.verdict, proof: report.verdict.proof, unknown: report.verdict.unknown, report };
    } catch (e) {
      row = { ...about, got: "failed", proof: [], unknown: [], error: String(e) };
    }
    rows.push(row);
    console.log(`${wrong(row) ? "WRONG " : ""}${row.name}: ${row.got} ${row.proof.join(" ; ") || row.error || row.unknown.slice(0, 5).join(" ; ")}`);
  }
  return rows;
}

if (process.argv[1]?.endsWith("/src/real.ts")) {
  const [{ connect }, { virtaxBench }] = await Promise.all([import("virtax"), import("./virtax-bench.ts")]);
  const client = await connect();
  const { tar } = await packFolder(new URL("../real", import.meta.url).pathname);
  const bench = await virtaxBench(client, "docker.io/library/node:22-slim", "forked", console.log, tar);
  let rows: Row[];
  try {
    rows = await runCases(bench, "/app", CASES);
  } finally {
    await bench.close();
    await client.close();
  }
  await mkdir("results", { recursive: true });
  const written = JSON.stringify({ at: new Date().toISOString(), rows }, (k, v: unknown) => (k === "body" || k === "headers" ? undefined : v), 1);
  await writeFile("results/real.json", written.replaceAll("sk_live_", "fake_"));
  const summary = ["## Real packages on real virtax", "", "| What | Twin says | Where |", "|---|---|---|", ...rows.map((r) => `| ${r.name}${r.advisory ? ` (${r.advisory})` : ""} | ${r.got} | ${(r.proof[0] ?? r.unknown[0] ?? r.error ?? "").slice(0, 160).replaceAll("|", "/").replaceAll("\n", " ")} |`), ""].join("\n");
  if (process.env["GITHUB_STEP_SUMMARY"]) await appendFile(process.env["GITHUB_STEP_SUMMARY"], summary);
  process.exitCode = rows.some(wrong) ? 1 : 0;
}
