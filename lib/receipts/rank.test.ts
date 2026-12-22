/**
 * Tests for rank.ts: golden vectors, coverage, ordering, non-mutation and intent matching.
 * Author: qdrtech
 * Date: 2026-12-21
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { PRESETS, score, rank, overlap, selectPrepared } from "./rank";
import { PREVIEW } from "./preview";
import type {
  Candidate,
  Coverage,
  MatchRequest,
  Prepared,
  Weights,
} from "./types";

const MANUAL: Weights = {
  resilience: 100,
  launches: 25,
  online: 25,
  ownership: 25,
};
const ALL: Coverage = {
  resilience: true,
  launches: true,
  online: true,
  ownership: true,
};
const NONE: Coverage = {
  resilience: false,
  launches: false,
  online: false,
  ownership: false,
};

/**
 * Finds a preview row by ID.
 * @param id candidate ID
 * @returns the PREVIEW row
 */
function row(id: string): Prepared {
  const p = PREVIEW.find((x) => x.id === id);
  if (!p) throw new Error(`missing preview row ${id}`);
  return p;
}

/**
 * Wraps a prepared row as an unscored candidate.
 * @param p prepared row
 * @param extra field overrides
 * @returns candidate
 */
function cand(p: Prepared, extra: Partial<Candidate> = {}): Candidate {
  return { ...p, score: null, overlap: [], ...extra };
}

/**
 * Builds a match request with defaults.
 * @param over field overrides
 * @returns match request
 */
function req(over: Partial<MatchRequest> = {}): MatchRequest {
  return {
    founderHandle: "",
    role: "eng",
    intent: "",
    interests: [],
    weights: PRESETS.balanced,
    mode: "synthetic",
    ...over,
  };
}

const GOLDEN: Record<string, Record<string, number>> = {
  kai: { balanced: 83, "grit-max": 57, "launch-proven": 93, manual: 64 },
  mara: { balanced: 74, "grit-max": 89, "launch-proven": 44, manual: 85 },
  dani: { balanced: 70, "grit-max": 40, "launch-proven": 88, manual: 49 },
};
const WEIGHTS: Record<string, Weights> = { ...PRESETS, manual: MANUAL };

for (const [id, byPreset] of Object.entries(GOLDEN)) {
  for (const [preset, expected] of Object.entries(byPreset)) {
    test(`golden ${id} ${preset} = ${expected}`, () => {
      const p = row(id);
      assert.equal(score(p.sig, p.coverage, WEIGHTS[preset]), expected);
    });
  }
}

test("all-zero weights fall back to balanced", () => {
  const p = row("kai");
  const zero = { resilience: 0, launches: 0, online: 0, ownership: 0 };
  assert.equal(score(p.sig, p.coverage, zero), 83);
});

test("no coverage gives null even with numeric placeholders", () => {
  assert.equal(score(row("kai").sig, NONE, PRESETS.balanced), null);
});

test("Kai launches-only coverage with launch weight gives 100", () => {
  const cov = { ...NONE, launches: true };
  const w = { resilience: 0, launches: 50, online: 0, ownership: 0 };
  assert.equal(score(row("kai").sig, cov, w), 100);
});

test("Kai launches-only coverage with resilience-only weight gives null", () => {
  const cov = { ...NONE, launches: true };
  const w = { resilience: 50, launches: 0, online: 0, ownership: 0 };
  assert.equal(score(row("kai").sig, cov, w), null);
});

test("balanced eng ranks Kai before Mara; grit-max reverses", () => {
  const list = [cand(row("mara")), cand(row("kai"))];
  assert.deepEqual(
    rank(list, PRESETS.balanced).map((c) => [c.id, c.score]),
    [
      ["kai", 83],
      ["mara", 74],
    ],
  );
  assert.deepEqual(
    rank(list, PRESETS["grit-max"]).map((c) => [c.id, c.score]),
    [
      ["mara", 89],
      ["kai", 57],
    ],
  );
});

test("measured zero ranks ahead of null", () => {
  const zeroSig = { resilience: 0, launches: 0, online: 0, ownership: 0 };
  const measured = cand(row("kai"), { id: "z-measured", sig: zeroSig });
  const unknown = cand(row("kai"), { id: "a-unknown", coverage: NONE });
  const out = rank([unknown, measured], PRESETS.balanced);
  assert.deepEqual(
    out.map((c) => [c.id, c.score]),
    [
      ["z-measured", 0],
      ["a-unknown", null],
    ],
  );
});

test("rank does not mutate input list or objects", () => {
  const list = [cand(row("mara")), cand(row("kai")), cand(row("dani"))];
  const before = structuredClone(list);
  const refs = [...list];
  const out = rank(list, PRESETS.balanced);
  assert.deepEqual(list, before);
  list.forEach((c, i) => assert.equal(c, refs[i]));
  out.forEach((c) => assert.ok(!list.includes(c)));
});

test("equal scores tie-break by ID", () => {
  const k = row("kai");
  const list = [cand(k, { id: "c" }), cand(k, { id: "a" }), cand(k, { id: "b" })];
  assert.deepEqual(
    rank(list, PRESETS.balanced).map((c) => c.id),
    ["a", "b", "c"],
  );
});

test("live all-null rows keep provider order", () => {
  const k = row("kai");
  const list = ["z", "a", "m"].map((id) =>
    cand(k, { id, mode: "live", coverage: NONE }),
  );
  for (const w of Object.values(WEIGHTS)) {
    assert.deepEqual(
      rank(list, w).map((c) => c.id),
      ["z", "a", "m"],
    );
  }
});

test("role isolation: Dani only for gtm", () => {
  const eng = selectPrepared(PREVIEW, req({ role: "eng" }));
  assert.deepEqual(eng.items.map((p) => p.id), ["kai", "mara"]);
  const gtm = selectPrepared(PREVIEW, req({ role: "gtm" }));
  assert.deepEqual(gtm.items.map((p) => p.id), ["dani"]);
});

test("explicit interest local-first matches Kai and Mara", () => {
  const out = selectPrepared(PREVIEW, req({ interests: ["local-first"] }));
  assert.deepEqual(out.items.map((p) => p.id), ["kai", "mara"]);
  assert.deepEqual(out.topics, ["local-first"]);
  assert.equal(out.status, "matched");
});

test("unrelated explicit interest returns empty with no_match", () => {
  const out = selectPrepared(PREVIEW, req({ interests: ["underwater basket weaving"] }));
  assert.deepEqual(out.items, []);
  assert.equal(out.status, "no_match");
});

test("unknown intent text returns role pool as unrecognized", () => {
  const out = selectPrepared(PREVIEW, req({ intent: "someone great at knitting" }));
  assert.deepEqual(out.items.map((p) => p.id), ["kai", "mara"]);
  assert.deepEqual(out.topics, []);
  assert.equal(out.status, "unrecognized");
});

test("empty intent and interests gives none", () => {
  const out = selectPrepared(PREVIEW, req({ intent: "   " }));
  assert.equal(out.status, "none");
  assert.equal(out.items.length, 2);
});

test("intent text containing local-first infers the topic", () => {
  const out = selectPrepared(
    PREVIEW,
    req({ intent: "We're building a Local-First developer tool" }),
  );
  assert.ok(out.topics.includes("local-first"));
  assert.deepEqual(out.items.map((p) => p.id), ["kai", "mara"]);
  assert.equal(out.status, "matched");
});

test("overlap normalizes case and dashes and dedupes", () => {
  assert.deepEqual(
    overlap(["Local_First", "local-first", "Local_First", "x"], ["local first"]),
    ["Local_First", "local-first"],
  );
});
