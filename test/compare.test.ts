import assert from "node:assert/strict";
import { test } from "node:test";
import { compare, judge, without } from "../src/compare.ts";
import { gzipSync } from "node:zlib";
import type { Event, Result } from "../src/types.ts";

const http = (at: number, body: string, path = "/"): Event => ({ at: at * 1000, kind: "http", host: "a.test", port: 443, method: "POST", path, headers: {}, body: Buffer.from(body).toString("base64") });
const ran = (...events: Event[]): Result => ({ exit: 0, timedOut: false, ms: 0, output: "", events });
const verdict = (...rounds: Parameters<typeof judge>[0]) => judge(rounds, false).verdict;

test("equal copies: no leak seen", () => {
  const r = ran(http(1, "{}"));
  const c = compare([r, r], r);
  assert.equal(c.differences.length, 0);
  assert.equal(verdict(c, c), "no leak seen");
});

test("a part only the other secret changes is a leak, and is named", () => {
  const c = compare([ran(http(1, '{"k":"A"}')), ran(http(2, '{"k":"A"}'))], ran(http(1, '{"k":"B"}')));
  assert.deepEqual(c.differences.map((d) => [d.why, d.where]), [["secret", "POST a.test:443 #1 body.k"]]);
  assert.equal(verdict(c, c), "leaks");
});

test("a part that differs between equal copies is never proof", () => {
  const c = compare([ran(http(1, '{"k":"A"}')), ran(http(1, '{"k":"B"}'))], ran(http(1, '{"k":"C"}')));
  assert.equal(verdict(c, c), "cannot tell");
});

test("random bytes whose number depends on the secret are a leak", () => {
  const c = compare([ran(http(1, "xxxx")), ran(http(1, "yyyy"))], ran(http(1, "zzzzz")));
  assert.ok(judge([c, c], false).proof.some((p) => p.endsWith("body(length)")));
});

test("a difference in one round alone is not proof", () => {
  const same = ran(http(1, "{}"));
  assert.equal(verdict(compare([same, same], ran(http(1, '{"odd":1}'))), compare([same, same], same)), "no leak seen");
});

test("a message only the other secret causes is a leak", () => {
  const one = ran(http(1, "{}"));
  const c = compare([one, one], ran(http(1, "{}"), http(2, "{}")));
  assert.equal(verdict(c, c), "leaks");
});

test("a secret in the path or the query is found", () => {
  for (const [a, b] of [["/x/A", "/x/B"], ["/?q=A", "/?q=B"]] as const) {
    const c = compare([ran(http(1, "{}", a)), ran(http(1, "{}", a))], ran(http(1, "{}", b)));
    assert.equal(verdict(c, c), "leaks");
  }
});

test("a pause counts only when it stands out from the worst noise anywhere", () => {
  const at = (...ts: number[]): Result => ran(...ts.map((t) => http(t, "{}")));
  const leak = compare([at(0, 100, 200), at(0, 103, 204)], at(0, 100, 500));
  assert.equal(verdict(leak, leak), "leaks");
  // The second pause agrees by luck, but the first shows how much this machine wavers.
  const lucky = compare([at(0, 100, 200), at(0, 180, 280)], at(0, 100, 260));
  assert.equal(verdict(lucky, lucky), "no leak seen");
});

test("an app that refuses the recorder's certificate is never cleared", () => {
  const r = ran(http(1, "{}"));
  assert.equal(judge([compare([r, r], r)], true).verdict, "cannot tell");
});

test("a name that holds the secret moves every round and is still a leak", () => {
  const dns = (name: string): Event => ({ at: 0, kind: "dns", host: `${name}.b.test`, port: 53 });
  const round = (one: string, two: string) => compare([ran(dns(one)), ran(dns(one))], ran(dns(two)));
  assert.equal(verdict(round("a", "b"), round("c", "d")), "leaks");
});

test("what goes to an allowed host is not a leak", () => {
  const c = compare([ran(http(1, "A")), ran(http(1, "A"))], ran(http(1, "B")));
  assert.equal(verdict(without(c, ["a.test"]), without(c, ["a.test"])), "no leak seen");
  assert.equal(verdict(without(c, ["test"])), "leaks");
});

test("lines of JSON and compressed bodies are read part by part", () => {
  const sent = (key: string): Event => ({ ...http(1, ""), body: gzipSync(`{"id":"${Math.random()}"}\n{"key":"${key}"}`).toString("base64"), headers: { "content-encoding": "gzip" } });
  const round = (a: string, b: string) => compare([ran(sent(a)), ran(sent(a))], ran(sent(b)));
  assert.ok(judge([round("a", "b"), round("c", "d")], false).proof.includes("POST a.test:443 #1 body.1.key"));
});
