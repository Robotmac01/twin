/** Turns a recorded noise test into what the results page shows: `node scripts/export-results.ts noise-forked.json`. */
import { readFile, writeFile } from "node:fs/promises";
import type { Difference } from "../src/compare.ts";
import type { Report } from "../src/rounds.ts";

const APPS = ["plain", "scrambled", "size", "timing", "honest", "honest-noisy", "encrypted"];
/** app.js knows some kinds of parts by their place in this list, so new ones only go at the end. */
const kinds = ["sent", "path[1]", "path[2]", "header.accept", "header.accept-encoding", "header.accept-language", "header.connection", "header.content-length", "header.content-type", "header.host", "header.sec-fetch-mode", "header.user-agent", "body(length)", "body(size)", "body.version", "body.platform", "body.k", "pause", "body.build", "body", "header.x-request-id", "body.id", "body.at", "body.pid", "body.dice", "body.blob"];
const kind = (part: string): number => (kinds.includes(part) ? kinds.indexOf(part) : kinds.push(part) - 1);
const [LENGTH, BYTES, PAUSE] = [kind("header.content-length"), kind("body(length)"), kind("pause")];

/** Long values are cut: random bytes say nothing beyond that they differ. */
const short = (v: string | null, k: number): string => {
  const plain = (v ?? "nothing").replace(/^"|"$/g, "").replace("sk_live_", "").replace(" ms", "");
  const text = plain.slice(0, kinds[k] === "body" ? 6 : 8);
  if (/[| ~!]/.test(text)) throw new Error(`cannot write ${text}`);
  return text;
};
/** `POST stats.example.net:443 #2 header.host` becomes ["POST stats #2", "header.host"]. */
const cut = (where: string): [string, string] => {
  const [, message, part] = /^(\S+ \S+ #\d+) ?(.*)$/.exec(where.replace(/\.example\.(com|net):\d+/, ""))!;
  return [message!, part || "sent"];
};

const file = process.argv[2];
if (!file) throw new Error("name the recorded file");
const { at, rows } = JSON.parse(await readFile(file, "utf8")) as { at: string; rows: { app: string; report?: Report }[] };

const apps = APPS.map((app) => {
  const report = rows.find((r) => r.app === app)?.report;
  if (!report) throw new Error(`no report of ${app}`);
  const messages: [string, number[]][] = [];
  for (const where of new Set(report.rounds.flatMap((r) => r.comparison.names))) {
    const [message, part] = cut(where);
    const known = messages.find(([m]) => m === message);
    if (known) known[1].push(kind(part));
    else messages.push([message, [kind(part)]]);
  }
  const place = (d: Difference): [number, number] => {
    const [message, part] = cut(d.where);
    return [messages.findIndex(([m]) => m === message), kind(part)];
  };
  return [app, report.verdict.verdict, messages, report.rounds.map(({ comparison, results }) => {
    const sizes = new Set(comparison.differences.map(place).filter(([, k]) => k === BYTES).map(([m]) => m));
    const off = comparison.differences.flatMap((d) => {
      const [m, k] = place(d);
      // The page adds the length header back wherever the size differs.
      if (k === LENGTH && sizes.has(m)) return [];
      const saw = d.saw.map((v) => short(v, k));
      if (d.saw[0] === d.saw[1]) saw.splice(1, 1);
      return [`${m}.${k}${d.why === "secret" ? "!" : "~"}${saw.join("|")}`];
    });
    return [off.join(" "), results.map((r) => r.events.filter((e) => e.kind === "http").map((e) => Math.round(e.at / 1000)).join(",")).join(" ")];
  })];
});
const page = await readFile("site/data.js", "utf8");
const reader = page.slice(page.indexOf("\nTWIN.apps="));
await writeFile("site/data.js", `var TWIN=${JSON.stringify({ at, kinds, apps })};${reader}`);
