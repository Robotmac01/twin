/** Runs every probe app on the local bench and writes what the results page shows. Needs root. */
import { writeFile } from "node:fs/promises";
import { examine } from "../src/rounds.ts";
import { localBench } from "../test/local-bench.ts";

const APPS = ["plain", "scrambled", "size", "timing", "honest", "honest-noisy", "encrypted"];
/** Long values are cut: random bytes say nothing beyond that they differ. */
const short = (v: string | null, where: string): string => {
  if (v === null) return "nothing";
  const plain = v.replace(/^"|"$/g, "").replace("sk_live_", "");
  const most = / body$/.test(where) ? 6 : 16;
  return plain.length > most ? `${plain.slice(0, most)}...` : plain;
};

/** `POST stats.example.net:443 #2 header.host` becomes ["POST stats #2", "header.host"]. */
const cut = (where: string): [string, string] => {
  const [, message, part] = /^(\S+ \S+ #\d+) ?(.*)$/.exec(where.replace(/\.example\.(com|net):\d+/, ""))!;
  return [message!, part || "sent"];
};

// Every app sends the same few parts again and again, so each kind of part is written once.
const kinds: string[] = [];
const kind = (part: string): number => (kinds.includes(part) ? kinds.indexOf(part) : kinds.push(part) - 1);

const apps = [];
for (const app of APPS) {
  const { verdict, rounds } = await examine(localBench(), { command: [process.execPath, `/opt/twin/probes/${app}.mjs`], cwd: "/opt/twin/probes", seconds: 30 });
  // The order in which parts were first seen, which is the order they were sent in.
  const names = [...new Set(rounds.flatMap((r) => r.comparison.names))];
  apps.push({
    app,
    verdict: verdict.verdict,
    // [message, kinds of its parts], in the order sent.
    messages: names.map(cut).reduce<[string, number[]][]>((all, [message, part]) => {
      const last = all.find(([m]) => m === message);
      if (last) last[1].push(kind(part));
      else all.push([message, [kind(part)]]);
      return all;
    }, []),
    rounds: rounds.map(({ comparison, results }) => ({
      // Parts that differ: [message, kind, 1 when the secret changed it or 0 for noise, copy 1, copy 2, copy 3].
      // A copy that saw what copy 1 saw is written as 0.
      off: comparison.differences.map((d) => {
        const [message, part] = cut(d.where);
        const saw = d.saw.map((v) => short(v, d.where));
        return [message, kind(part), d.why === "secret" ? 1 : 0, ...saw.map((v, i) => (i > 0 && d.saw[i] === d.saw[0] ? 0 : v))];
      }),
      at: results.map((r) => r.events.filter((e) => e.kind === "http").map((e) => Math.round(e.at / 1000))),
    })),
  });
}
await writeFile("site/results.json", JSON.stringify({ kinds, apps }));
