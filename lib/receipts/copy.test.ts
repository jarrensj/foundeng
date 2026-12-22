/**
 * Tests for template() and generate(): stage copy gating, citations, generic
 * fallback and the model-failure fallback.
 * Author: qdrtech
 * Date: 2026-12-21
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { generate, template } from "./copy";
import { extract, validatePrepared } from "./evidence";
import type { RawCandidate } from "./types";

const AT = "2026-12-10T12:00:00.000Z";
const MARA_HERO =
  "Day 187: replay debugger caught a duplicate queue job after a retry; traced the idempotency key through both attempts.";

/**
 * Build a tiny synthetic raw candidate with one demo post and one owned project.
 * @param id candidate ID
 * @param excerpt hero excerpt for the post and project proof
 * @returns raw candidate
 */
function tiny(id: string, excerpt: string): RawCandidate {
  return {
    id,
    name: id[0].toUpperCase() + id.slice(1),
    handle: "@demo_" + id,
    role: "eng",
    mode: "synthetic",
    socials: { x: null, github: null, site: null },
    topics: ["devtools"],
    sources: [
      { id: id + ":post:0:source", source: "X", at: AT, excerpt, url: null },
      { id: id + ":project:0:proof", source: "GitHub", at: AT, excerpt: excerpt + " Original project.", url: null },
    ],
    posts: [
      { id: id + ":post:0", at: AT, text: excerpt, kind: "demo", original: true, likes: 0, reposts: 0, evidenceId: id + ":post:0:source" },
    ],
    projects: [
      { id: id + ":project:0", title: "Hero Project", type: "repository", at: AT, owner: true, original: true, shipped: true, releaseId: id + ":release:0", evidenceIds: [id + ":project:0:proof"] },
    ],
    employment: null,
    employmentKnown: true,
    companyPosts: [],
    peers: [],
    ownGitHubSummary: null,
    observedCoverage: { resilience: true, launches: true, online: true, ownership: true },
    window: { from: "2026-06-04T00:00:00.000Z", until: "2026-12-21T00:00:00.000Z", scope: "fictional sample" },
  };
}

test("Mara stage copy appears only when her hero excerpt is in the evidence map", () => {
  const core = extract(tiny("mara", MARA_HERO));
  const d = template(core);
  assert.equal(
    d.dm,
    "Mara, I saw your replay debugger trace a duplicate queue job after a retry. I'm exploring a local-first devtool and would love to hear how you modeled the retry boundary. Open to a short chat?",
  );
  assert.deepEqual(d.questions, [
    "How did you preserve the idempotency key across the two retry attempts?",
    "What changed in your replay design after spotting the duplicate?",
  ]);
  assert.deepEqual(d.copyRefs.dm, ["mara:post:0:source", "mara:project:0:proof"]);
  assert.equal(d.copySource, "template");
  validatePrepared({ ...core, ...d });

  const other = template(extract(tiny("mara", "Shipped a queue dashboard.")));
  assert.doesNotMatch(other.dm, /replay debugger/);
});

test("generic template cites the project proof and the release aggregate", () => {
  const core = extract(tiny("kai", "Published a typed SDK release that isolates transport failures. More text."));
  const d = template(core);
  assert.equal(d.tldr, "Kai: Published a typed SDK release that isolates transport failures.");
  assert.deepEqual(d.copyRefs.tldr, ["kai:project:0:proof"]);
  assert.equal(d.questions.length, 2);
  assert.notEqual(d.questions[0], d.questions[1]);
  assert.deepEqual(d.copyRefs.questions[1], ["kai:metric:launches"]);
  validatePrepared({ ...core, ...d });
});

test("no supported work gives a generic opt-in with no factual refs", () => {
  const raw = tiny("eve", "x");
  raw.sources = [];
  raw.posts = [];
  raw.projects = [];
  const core = extract(raw);
  const d = template(core);
  assert.deepEqual(d.questions, []);
  assert.deepEqual(d.copyRefs, { tldr: [], dm: [], questions: [] });
  validatePrepared({ ...core, ...d });
});

test("dm stays at or under 280 characters for long names and excerpts", () => {
  const raw = tiny("x".repeat(80), "A".repeat(600) + ".");
  const d = template(extract(raw));
  assert.ok(d.dm.length <= 280, String(d.dm.length));
});

test("model failure fallback: generate returns the template without a provider key", async () => {
  const core = extract(tiny("mara", MARA_HERO));
  assert.deepEqual(await generate(core), template(core));
});
