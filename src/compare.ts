import { brotliDecompressSync, gunzipSync, inflateSync, zstdDecompressSync } from "node:zlib";
import type { Event, Result } from "./types.ts";

/**
 * Two copies held the same secret (`same`), one held another (`other`).
 * - secret: the two agree and the third does not, so the secret is what changed it.
 * - noise: the two already disagree, so nothing can be said from this part alone.
 */
export type Why = "secret" | "noise";

export interface Difference {
  why: Why;
  /** Where: the message and the part of it, such as `POST stats.example.net:443 #1 body.k`. */
  where: string;
  /** What each copy had there: the two with the same secret, then the third. */
  saw: [string | null, string | null, string | null];
}

export interface Comparison {
  /** Every part looked at, pauses included, in the order they were sent. */
  names: string[];
  parts: number;
  equal: number;
  differences: Difference[];
}

/** A gap must stand out from the noise by this many times its own size, and by this many milliseconds. */
const TIMES = 4;
const LEAST_MS = 40;

type Parts = Map<string, string>;

function leaves(value: unknown, at: string, into: Parts): void {
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value);
    into.set(`${at}(size)`, String(entries.length));
    for (const [k, v] of entries) leaves(v, `${at}.${k}`, into);
  } else into.set(at, JSON.stringify(value));
}

const UNPACK: Record<string, (b: Buffer, most: { maxOutputLength: number }) => Buffer> = { gzip: gunzipSync, deflate: inflateSync, br: brotliDecompressSync, zstd: zstdDecompressSync };

/** Reads a body as JSON, as lines of JSON, or as a form, compressed or not. What is none of these is compared whole. */
function open(body: Buffer, encoding = ""): unknown {
  try {
    // Some senders compress without saying so.
    const how = UNPACK[encoding.trim().toLowerCase()] ?? (body[0] === 0x1f && body[1] === 0x8b ? gunzipSync : undefined);
    const text = (how ? how(body, { maxOutputLength: 16 << 20 }) : body).toString("utf8");
    try {
      return JSON.parse(text);
    } catch {
      if (/^\s*[[{]/.test(text)) return Object.fromEntries(text.split("\n").filter((l) => l.trim()).map((l, i) => [i, JSON.parse(l) as unknown]));
      if (/^[\w.%[\]-]+=[^\s]*$/.test(text)) return Object.fromEntries(new URLSearchParams(text));
      return undefined;
    }
  } catch {
    return undefined;
  }
}

/** Names each message by what it is and how many of the same came before it, so that parallel messages still line up. */
function split(events: readonly Event[]): { parts: Parts; gaps: Map<string, number> } {
  const parts: Parts = new Map();
  const gaps = new Map<string, number>();
  const seen = new Map<string, number>();
  let last = 0;
  for (const e of events) {
    const base = e.kind === "http" ? `${e.method} ${e.host}:${e.port}` : `${e.kind} ${e.host}:${e.port}`;
    const nth = (seen.get(base) ?? 0) + 1;
    seen.set(base, nth);
    const at = `${base} #${nth}`;
    parts.set(at, "sent");
    if (e.kind === "http" || e.kind === "raw") {
      gaps.set(at, (e.at - last) / 1000);
      last = e.at;
    }
    if (e.path !== undefined) {
      const [path, query] = e.path.split(/\?(.*)/s) as [string, string?];
      path.split("/").forEach((piece, i) => i > 0 && parts.set(`${at} path[${i}]`, piece));
      let n = 0;
      for (const [k, v] of new URLSearchParams(query ?? "")) parts.set(`${at} query.${k}[${n++}]`, v);
    }
    for (const [k, v] of Object.entries(e.headers ?? {})) parts.set(`${at} header.${k}`, v);
    if (e.body) {
      const body = Buffer.from(e.body, "base64");
      parts.set(`${at} body(length)`, String(body.length));
      const read = open(body, e.headers?.["content-encoding"]);
      if (read !== null && typeof read === "object") leaves(read, `${at} body`, parts);
      else parts.set(`${at} body`, e.body);
    }
  }
  return { parts, gaps };
}

export function compare(same: readonly [Result, Result], other: Result): Comparison {
  const [a, b, c] = [same[0], same[1], other].map((r) => split(r.events)) as [ReturnType<typeof split>, ReturnType<typeof split>, ReturnType<typeof split>];
  const differences: Difference[] = [];
  const all = [...new Set([...a.parts.keys(), ...b.parts.keys(), ...c.parts.keys()])];
  for (const where of all) {
    const saw = [a, b, c].map((s) => s.parts.get(where) ?? null) as Difference["saw"];
    if (saw[0] !== saw[1]) differences.push({ why: "noise", where, saw });
    else if (saw[0] !== saw[2]) differences.push({ why: "secret", where, saw });
  }
  // The pause before the first message is the app starting, which varies most and says least.
  const pauses = [...a.gaps].slice(1).flatMap(([where, x]) => {
    const y = b.gaps.get(where), z = c.gaps.get(where);
    return y === undefined || z === undefined ? [] : [{ where, x, y, z }];
  });
  // The worst disagreement anywhere between the two equal copies is the noise for every pause:
  // one pause can agree by luck.
  const noise = Math.max(0, ...pauses.map(({ x, y }) => Math.abs(x - y)));
  for (const { where, x, y, z } of pauses) {
    const off = Math.min(Math.abs(z - x), Math.abs(z - y));
    if (off > LEAST_MS && off > TIMES * noise) {
      differences.push({ why: "secret", where: `${where} pause`, saw: [x, y, z].map((v) => `${v.toFixed(0)} ms`) as Difference["saw"] });
    }
  }
  const parts = all.length;
  const names = [...all, ...pauses.map((p) => `${p.where} pause`)];
  return { names, parts, equal: parts - differences.filter((d) => !d.where.endsWith(" pause")).length, differences };
}

/** The host in a place such as `POST api.example.com:443 #1 body.k`. */
export const hostOf = (where: string): string => /^\S+ (\S+):\d+ #\d+/.exec(where)?.[1] ?? "";

/** Leaves out what was sent to hosts the secret is meant for. */
export const without = (c: Comparison, allowed: readonly string[]): Comparison =>
  ({ ...c, differences: c.differences.filter((d) => !allowed.includes(hostOf(d.where))) });

export type Verdict = "leaks" | "cannot tell" | "no leak seen";

/**
 * A leak has to show in every round, each with new secrets, because one odd
 * run in three would otherwise look like one. It has to show in the same place, except for what
 * each secret moves elsewhere: a pause, or a name that holds the secret, such as a looked-up host,
 * which only copies with that secret have.
 */
export function judge(rounds: readonly Comparison[], refused: boolean): { verdict: Verdict; proof: string[]; unknown: string[] } {
  const places = rounds.map((r) => new Set(r.differences.filter((d) => d.why === "secret").map((d) => d.where)));
  const first = places[0] ?? new Set<string>();
  const proof = [...first].filter((where) => !where.endsWith(" pause") && places.every((p) => p.has(where)));
  const moving: ((d: Difference) => boolean)[] = [(d) => d.where.endsWith(" pause"), (d) => d.saw.includes(null)];
  for (const moves of moving) {
    const found = rounds.map((r) => r.differences.filter((d) => d.why === "secret" && moves(d)).map((d) => d.where));
    if (found.length > 0 && found.every((f) => f.length > 0)) proof.push(...found[0]!.filter((w) => !proof.includes(w)));
  }
  const unknown = [...new Set(rounds.flatMap((r) => r.differences.filter((d) => d.why === "noise").map((d) => d.where)))];
  if (refused) unknown.push("a connection the app would not let the recorder read");
  return { verdict: proof.length > 0 ? "leaks" : unknown.length > 0 ? "cannot tell" : "no leak seen", proof, unknown };
}
