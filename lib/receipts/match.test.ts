/**
 * Tests for request validation and match composition. Owned by A1.
 * Author: qdrtech
 * Date: 2026-12-21
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { executeMatch, MatchError, parseRequest } from "./match";
import type { MatchRequest, Weights } from "./types";
import { PREVIEW } from "./preview";

const BALANCED: Weights = { resilience: 25, launches: 25, online: 25, ownership: 25 };
const GRIT: Weights = { resilience: 70, launches: 10, online: 10, ownership: 10 };

/**
 * Build a validated request with overrides.
 * @param over fields to override
 * @returns a MatchRequest
 */
function req(over: Partial<MatchRequest> = {}): MatchRequest {
  return {
    founderHandle: "",
    role: "eng",
    intent: "",
    interests: [],
    weights: BALANCED,
    mode: "synthetic",
    ...over,
  };
}

/**
 * Assert that a call throws a MatchError with a code.
 * @param fn function to call
 * @param code expected error code
 */
function throwsCode(fn: () => unknown, code: string): void {
  assert.throws(fn, (e: unknown) => e instanceof MatchError && e.code === code);
}

test("parseRequest applies defaults and trims", () => {
  const r = parseRequest({
    role: "eng",
    weights: BALANCED,
    intent: "  local-first  ",
    interests: [" devtools ", " "],
  });
  assert.deepEqual(r, {
    role: "eng",
    mode: "synthetic",
    weights: BALANCED,
    founderHandle: "",
    intent: "local-first",
    interests: ["devtools"],
  });
});

test("parseRequest rejects invalid input", () => {
  const ok = { role: "eng", weights: BALANCED };
  const bad: unknown[] = [
    null,
    [],
    "x",
    { role: "bad", weights: {} },
    { weights: BALANCED },
    { ...ok, mode: "blended" },
    { role: "eng" },
    { role: "eng", weights: { ...BALANCED, online: 101 } },
    { role: "eng", weights: { ...BALANCED, online: -1 } },
    { role: "eng", weights: { ...BALANCED, online: "25" } },
    { role: "eng", weights: { resilience: 25, launches: 25, online: 25 } },
    { role: "eng", weights: { ...BALANCED, extra: 1 } },
    { ...ok, intent: "x".repeat(501) },
    { ...ok, founderHandle: "x".repeat(65) },
    { ...ok, founderHandle: 5 },
    { ...ok, interests: ["a", "b", "c", "d", "e", "f", "g"] },
    { ...ok, interests: ["x".repeat(65)] },
    { ...ok, interests: "devtools" },
  ];
  for (const b of bad) throwsCode(() => parseRequest(b), "INVALID_REQUEST");
});

test("parseRequest drops unknown weight keys from the result object", () => {
  const r = parseRequest({ role: "gtm", weights: { ownership: 1, online: 2, launches: 3, resilience: 4 } });
  assert.deepEqual(Object.keys(r.weights), ["resilience", "launches", "online", "ownership"]);
});

test("balanced eng returns Kai 83 then Mara 74 on preview stage", async () => {
  const res = await executeMatch(req({ intent: "local-first" }));
  assert.deepEqual(
    res.candidates.map((c) => [c.id, c.score]),
    [["kai", 83], ["mara", 74]],
  );
  assert.deepEqual(res.candidates[0].overlap, ["local-first"]);
  assert.equal(res.meta.stage, "preview");
  assert.equal(res.meta.dataMode, "synthetic");
  assert.equal(res.meta.dataVersion, "preview-v1");
  assert.equal(res.meta.intentStatus, "matched");
  assert.equal(res.meta.schemaVersion, "1");
});

test("grit-max eng returns Mara 89 then Kai 57", async () => {
  const res = await executeMatch(req({ weights: GRIT }));
  assert.deepEqual(
    res.candidates.map((c) => [c.id, c.score]),
    [["mara", 89], ["kai", 57]],
  );
  assert.equal(res.meta.intentStatus, "none");
});

test("manual 100/25/25/25 gives Mara 85 and Kai 64", async () => {
  const res = await executeMatch(
    req({ weights: { resilience: 100, launches: 25, online: 25, ownership: 25 } }),
  );
  assert.deepEqual(
    res.candidates.map((c) => [c.id, c.score]),
    [["mara", 85], ["kai", 64]],
  );
});

test("gtm returns only Dani at 70", async () => {
  const res = await executeMatch(req({ role: "gtm" }));
  assert.deepEqual(
    res.candidates.map((c) => [c.id, c.score]),
    [["dani", 70]],
  );
});

test("all-zero weights fall back to balanced", async () => {
  const res = await executeMatch(
    req({ weights: { resilience: 0, launches: 0, online: 0, ownership: 0 } }),
  );
  assert.deepEqual(res.candidates.map((c) => c.score), [83, 74]);
});

test("unrelated explicit interest returns empty no_match", async () => {
  const res = await executeMatch(req({ interests: ["underwater basket weaving"] }));
  assert.deepEqual(res.candidates, []);
  assert.equal(res.meta.intentStatus, "no_match");
});

test("unknown intent text returns role pool with honest message", async () => {
  const res = await executeMatch(req({ intent: "something else entirely" }));
  assert.equal(res.candidates.length, 2);
  assert.equal(res.meta.intentStatus, "unrecognized");
  assert.ok(res.meta.message);
});

test("live mode throws LIVE_UNAVAILABLE", async () => {
  await assert.rejects(
    executeMatch(req({ mode: "live" })),
    (e: unknown) => e instanceof MatchError && e.code === "LIVE_UNAVAILABLE",
  );
});

test("executeMatch does not mutate PREVIEW", async () => {
  const before = JSON.stringify(PREVIEW);
  await executeMatch(req({ weights: GRIT, interests: ["devtools"] }));
  assert.equal(JSON.stringify(PREVIEW), before);
});
