import { compare, judge, without, type Comparison } from "./compare.ts";
import { fakeKey } from "./secret.ts";
import type { Bench, Job, Result } from "./types.ts";

export interface Report {
  verdict: ReturnType<typeof judge>;
  rounds: { comparison: Comparison; results: Result[] }[];
}

const FIRST = 2;
/**
 * How many more rounds a suspected leak has to survive. Something with few values, such as the length of a
 * random number, agrees twice and then differs in up to a quarter of all rounds: two rounds called an honest app
 * a leak in 2 of 40 runs.
 */
const CONFIRM = 4;

export interface App extends Omit<Job, "files" | "env"> {
  /** The variable the app reads its secret from. It is set, and also written to `envFile`. */
  key: string;
  envFile: string;
  /** What a secret of this kind starts with. */
  prefix?: string | undefined;
  /** Hosts the secret is meant for, such as the API it opens. */
  allowed?: readonly string[] | undefined;
}

/** Runs an app in three copies a round: two hold one secret, the third another. */
export async function examine(bench: Bench, app: App): Promise<Report> {
  const rounds: Report["rounds"] = [];
  const verdict = (): Report["verdict"] => {
    const refused = rounds.some((r) => r.results.some((x) => x.events.some((e) => e.kind === "tls-refused" && !app.allowed?.includes(e.host))));
    return judge(rounds.map((r) => without(r.comparison, app.allowed ?? [])), refused);
  };
  while (rounds.length < FIRST || (rounds.length < FIRST + CONFIRM && verdict().verdict === "leaks")) {
    const [one, two] = [fakeKey(app.prefix), fakeKey(app.prefix)];
    const job = (key: string): Job => ({ command: app.command, cwd: app.cwd, seconds: app.seconds, answers: app.answers ?? {}, env: { [app.key]: key }, files: { [app.envFile]: `${app.key}=${key}\n` } });
    const results = await bench.run([job(one), job(one), job(two)]);
    const broken = results.find((r) => r.exit !== 0 || r.timedOut);
    if (broken) throw new Error(`the app did not end well in a copy (exit ${broken.exit}${broken.timedOut ? ", out of time" : ""}): ${broken.output.slice(-400)}`);
    rounds.push({ comparison: compare([results[0]!, results[1]!], results[2]!), results });
  }
  return { verdict: verdict(), rounds };
}
