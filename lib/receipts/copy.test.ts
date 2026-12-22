/**
 * Tests for template() and generate(): stage copy gating, citations, generic
 * fallback, and model output checks with a stubbed fetch (no real calls).
 * Author: qdrtech
 * Date: 2026-12-21
 */
import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { MODEL_TIMEOUT_MS, generate, generateReport, selectFacts, template } from "./copy";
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

const realFetch = globalThis.fetch;
const realKey = process.env.ANTHROPIC_API_KEY;
let calls: { url: string; init: RequestInit }[] = [];

/**
 * Replace fetch with a stub that records calls and runs a handler.
 * @param handler returns the stub response or throws
 */
function stubFetch(handler: (init: RequestInit) => Response | Promise<Response>): void {
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return handler(init ?? {});
  }) as typeof fetch;
}

/**
 * Build a Messages API response body that carries the given JSON as text.
 * @param out model output object
 * @param stop stop_reason value
 * @returns HTTP 200 response
 */
function modelResponse(out: unknown, stop = "end_turn"): Response {
  return Response.json({ stop_reason: stop, content: [{ type: "text", text: JSON.stringify(out) }] });
}

beforeEach(() => {
  calls = [];
  process.env.ANTHROPIC_API_KEY = "test-key-not-real";
  stubFetch(() => {
    throw new Error("unexpected fetch");
  });
});

afterEach(() => {
  globalThis.fetch = realFetch;
  if (realKey === undefined) delete process.env.ANTHROPIC_API_KEY;
  else process.env.ANTHROPIC_API_KEY = realKey;
});

const maraCore = () => extract(tiny("mara", MARA_HERO));
const goodOutput = (id: string) => ({
  tldr: { text: "Mara built a replay debugger that caught a duplicate queue job after a retry.", refs: [id] },
  dm: { text: "Hi Mara, I saw your replay debugger catch a duplicate queue job after a retry. Open to a short chat about it?", refs: [id] },
  questions: [
    { text: "How did you carry the idempotency key across both attempts?", refs: [id] },
    { text: "What did the replay show about the retry boundary?", refs: [id] },
  ],
});

test("model: valid output becomes a model draft with cited refs", async () => {
  const core = maraCore();
  const id = selectFacts(core)[0].id;
  stubFetch(() => modelResponse(goodOutput(id)));
  const r = await generateReport(core);
  assert.equal(r.fallback, null);
  assert.equal(r.draft.copySource, "model");
  assert.deepEqual(r.draft.copyRefs.dm, [id]);
  assert.equal(calls.length, 1);
  const body = JSON.parse(String(calls[0].init.body));
  assert.equal(body.model, "claude-opus-5-5");
  assert.ok(body.output_config.format.schema);
  assert.ok(JSON.parse(body.messages[0].content).facts.length <= 6);
  assert.ok(calls[0].init.signal instanceof AbortSignal);
  validatePrepared({ ...core, ...r.draft });
});

test("model: a ref outside the evidence falls back to the template", async () => {
  const core = maraCore();
  const out = goodOutput(selectFacts(core)[0].id);
  out.questions[1].refs = ["mara:invented"];
  stubFetch(() => modelResponse(out));
  const r = await generateReport(core);
  assert.equal(r.fallback, "unknown ref mara:invented");
  assert.deepEqual(r.draft, template(core));
});

test("model: an overlong DM falls back to the template", async () => {
  const core = maraCore();
  const out = goodOutput(selectFacts(core)[0].id);
  out.dm.text = "Hi Mara, " + "a".repeat(280);
  stubFetch(() => modelResponse(out));
  const r = await generateReport(core);
  assert.equal(r.fallback, "dm over 280 characters");
  assert.equal(r.draft.copySource, "template");
});

test("model: invented numbers, wrong name, extra questions and refusals fall back", async () => {
  const core = maraCore();
  const id = selectFacts(core)[0].id;
  const num = goodOutput(id);
  num.tldr.text = "Mara cut retries by 40% with a replay debugger.";
  stubFetch(() => modelResponse(num));
  assert.equal((await generateReport(core)).fallback, "unsupported number 40");
  const name = goodOutput(id);
  name.dm.text = "Hi Maria, open to a short chat about your replay debugger?";
  stubFetch(() => modelResponse(name));
  assert.equal((await generateReport(core)).fallback, "name missing from tldr or dm");
  const three = goodOutput(id);
  three.questions.push({ text: "A third question?", refs: [id] });
  stubFetch(() => modelResponse(three));
  assert.equal((await generateReport(core)).fallback, "more than 2 questions");
  stubFetch(() => modelResponse(goodOutput(id), "refusal"));
  assert.equal((await generateReport(core)).fallback, "stop_reason refusal");
  stubFetch(() => new Response("nope", { status: 500 }));
  assert.equal((await generateReport(core)).fallback, "http 500");
});

test("model: a number inside a longer fact number does not count as supported", async () => {
  const core = extract(tiny("mara", MARA_HERO + " Job sync-push#4471 retried."));
  const id = selectFacts(core)[0].id;
  assert.match(core.evidence[id].excerpt, /4471/);
  const out = goodOutput(id);
  out.tldr.text = "Mara traced 47 retries with a replay debugger.";
  stubFetch(() => modelResponse(out));
  const r = await generateReport(core);
  assert.equal(r.fallback, "unsupported number 47");
  assert.deepEqual(r.draft, template(core));
});

test("model: a timeout falls back to the template with no retry", async () => {
  const core = maraCore();
  stubFetch(() => {
    throw new DOMException("The operation timed out.", "TimeoutError");
  });
  const r = await generateReport(core);
  assert.equal(r.fallback, "timeout");
  assert.deepEqual(r.draft, template(core));
  assert.equal(calls.length, 1);
  assert.equal(MODEL_TIMEOUT_MS, 8000);
});

test("model failure fallback: a missing key returns the template without a request", async () => {
  delete process.env.ANTHROPIC_API_KEY;
  const core = maraCore();
  assert.deepEqual(await generate(core), template(core));
  assert.equal((await generateReport(core)).fallback, "missing ANTHROPIC_API_KEY");
  assert.equal(calls.length, 0);
});
