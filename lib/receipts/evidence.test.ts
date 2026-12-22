/**
 * Tests for extract() and validatePrepared(): synthetic proof counts, event
 * edges, company rules, peer rules, evidence refs and live rules.
 * Author: qdrtech
 * Date: 2026-12-21
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { clip, extract, longestRun, validatePrepared } from "./evidence";
import { template } from "./copy";
import { PREVIEW } from "./preview";
import { SIGNAL_KEYS } from "./types";
import { buildEdgeCases, buildExtendedSamples, buildSamples } from "./synthetic";
import type { Prepared, RawCandidate, RawPeer, Role } from "./types";

const DAY = 86400000;
const END = Date.parse("2026-12-21T00:00:00Z");
const FROM = END - 200 * DAY;
const at = (i: number) => new Date(FROM + i * DAY + 12 * 3600000).toISOString();
const WINDOW = {
  from: new Date(FROM).toISOString(),
  until: new Date(END).toISOString(),
  scope: "200-day fictional public-work sample",
};

type Spec = {
  id: string;
  role: Role;
  streak: number;
  activeDays: number;
  releases: number;
  owned: number;
  hero: string;
};

/**
 * Build a fictional raw candidate the same way as the spec §5 recipe.
 * @param s scenario counts
 * @returns raw candidate
 */
function build(s: Spec): RawCandidate {
  const raw: RawCandidate = {
    id: s.id,
    name: s.id[0].toUpperCase() + s.id.slice(1),
    handle: "@demo_" + s.id,
    role: s.role,
    mode: "synthetic",
    socials: { x: null, github: null, site: null },
    topics: ["devtools"],
    sources: [],
    posts: [],
    projects: [],
    employment: null,
    employmentKnown: true,
    companyPosts: [],
    peers: [],
    ownGitHubSummary: null,
    observedCoverage: { resilience: true, launches: true, online: true, ownership: true },
    window: WINDOW,
  };
  for (let i = 0; i < s.activeDays; i++) {
    const id = s.id + ":post:" + i;
    const text = i === s.streak - 1 ? s.hero : i < s.streak ? "Day " + (i + 1) + ": demo" : "Work update";
    raw.posts.push({
      id,
      at: at(i),
      text,
      kind: i < s.streak ? "demo" : "work",
      original: true,
      likes: i < s.streak ? 0 : 3,
      reposts: 0,
      evidenceId: id + ":source",
    });
    raw.sources.push({ id: id + ":source", source: "X", at: at(i), excerpt: text, url: null });
  }
  for (let i = 0; i < s.owned; i++) {
    const id = s.id + ":project:" + i;
    raw.sources.push({
      id: id + ":proof",
      source: s.role === "eng" ? "GitHub" : "Web",
      at: at(190 + i),
      excerpt: (i === 0 ? s.hero + " " : "") + "Original shipped project " + i + ".",
      url: null,
    });
    raw.projects.push({
      id,
      title: "Project " + i,
      type: "repository",
      at: at(190 + i),
      owner: true,
      original: true,
      shipped: true,
      releaseId: i < s.releases ? s.id + ":release:" + i : null,
      evidenceIds: [id + ":proof"],
    });
  }
  return raw;
}

const MARA_HERO =
  "Day 187: replay debugger caught a duplicate queue job after a retry; traced the idempotency key through both attempts.";
const kai = () => build({ id: "kai", role: "eng", streak: 72, activeDays: 180, releases: 4, owned: 4, hero: "Published a typed SDK release." });
const mara = () => build({ id: "mara", role: "eng", streak: 187, activeDays: 188, releases: 1, owned: 3, hero: MARA_HERO });
const dani = () => build({ id: "dani", role: "gtm", streak: 36, activeDays: 120, releases: 4, owned: 4, hero: "Published an onboarding teardown." });

const vec = (raw: RawCandidate) => SIGNAL_KEYS.map((k) => extract(raw).sig[k]);
const observed = (raw: RawCandidate) => SIGNAL_KEYS.map((k) => extract(raw).signalDetails[k].observed);
const prepared = (raw: RawCandidate): Prepared => {
  const core = extract(raw);
  return { ...core, ...template(core) };
};

test("synthetic proof: derived counts and golden sig vectors", () => {
  assert.deepEqual(observed(kai()), [72, 4, 180, 4]);
  assert.deepEqual(observed(mara()), [187, 1, 188, 3]);
  assert.deepEqual(observed(dani()), [36, 4, 120, 4]);
  assert.deepEqual(vec(kai()), [40, 100, 90, 100]);
  assert.deepEqual(vec(mara()), [100, 25, 94, 75]);
  assert.deepEqual(vec(dani()), [20, 100, 60, 100]);
});

test("longestRun dedupes days and breaks on gaps", () => {
  assert.equal(longestRun([]).length, 0);
  assert.deepEqual(longestRun(["2026-01-03", "2026-01-01", "2026-01-02", "2026-01-02", "2026-01-05"]), [
    "2026-01-01",
    "2026-01-02",
    "2026-01-03",
  ]);
});

test("event edge: duplicate UTC day counts once", () => {
  const raw = kai();
  raw.posts.push({ ...raw.posts[5], id: "kai:post:dup", at: at(5).slice(0, 10) + "T23:00:00.000Z" });
  raw.posts.push({ ...raw.posts[6] });
  const core = extract(raw);
  assert.equal(core.signalDetails.resilience.observed, 72);
  assert.equal(core.signalDetails.online.observed, 180);
});

test("event edge: missing likes and gaps break the streak", () => {
  const raw = kai();
  raw.posts[10] = { ...raw.posts[10], likes: null };
  assert.equal(extract(raw).signalDetails.resilience.observed, 61);
  const gap = kai();
  gap.posts.splice(30, 1);
  assert.equal(extract(gap).signalDetails.resilience.observed, 41);
  assert.equal(extract(gap).signalDetails.online.observed, 179);
});

test("event edge: window start included, end excluded", () => {
  const raw = build({ id: "w", role: "eng", streak: 0, activeDays: 0, releases: 0, owned: 0, hero: "" });
  for (const [id, t] of [["start", WINDOW.from], ["end", WINDOW.until], ["before", new Date(FROM - 1).toISOString()]]) {
    raw.posts.push({ id, at: t, text: id, kind: "work", original: true, likes: 1, reposts: 0, evidenceId: id + ":s" });
    raw.sources.push({ id: id + ":s", source: "X", at: t, excerpt: id, url: null });
  }
  assert.equal(extract(raw).signalDetails.online.observed, 1);
});

test("event edge: duplicate release, fork, unproven project, company credit", () => {
  const raw = kai();
  raw.projects.push({ ...raw.projects[0], id: "kai:project:dup-release" });
  raw.projects.push({ ...raw.projects[1], id: "kai:project:fork", original: false, releaseId: "kai:release:fork" });
  raw.projects.push({ ...raw.projects[1], id: "kai:project:noproof", releaseId: "kai:release:x", evidenceIds: ["missing"] });
  raw.employment = { handle: "@demo_sync_co", from: at(40), until: at(150), complete: true };
  raw.companyPosts = [
    { id: "kai:org:1", companyHandle: "@demo_sync_co", at: at(100), kind: "release", releaseId: "co:r1", evidenceId: "kai:org:1:proof" },
    { id: "kai:org:2", companyHandle: "@demo_sync_co", at: at(101), kind: "release", releaseId: "co:r1", evidenceId: "kai:org:2:proof" },
    { id: "kai:org:3", companyHandle: "@demo_sync_co", at: at(102), kind: "teaser", releaseId: "co:r2", evidenceId: "kai:org:1:proof" },
  ];
  raw.sources.push(
    { id: "kai:org:1:proof", source: "Company", at: at(100), excerpt: "Sync Console v1 (fictional).", url: null },
    { id: "kai:org:2:proof", source: "Company", at: at(101), excerpt: "Repeated v1 launch.", url: null },
  );
  const core = extract(raw);
  assert.equal(core.signalDetails.launches.observed, 4);
  assert.equal(core.signalDetails.ownership.observed, 5);
  assert.equal(core.company.verdict, "SHIPPED");
  assert.match(core.company.note, /^1 distinct company release\. /);
  assert.match(core.company.note, /not proof of contribution/);
  const agg = core.evidence[core.company.evidenceIds[0]];
  assert.deepEqual(agg.sourceIds, ["kai:org:1:proof", "kai:org:2:proof"]);
  assert.ok(!core.signalRefs.launches.some((r) => core.evidence[r].sourceIds.includes("kai:org:1:proof")));
});

test("company: before start / at end, complete vs partial, no prior, unknown", () => {
  const base = () => {
    const raw = kai();
    raw.employment = { handle: "@co", from: at(40), until: at(150), complete: true };
    raw.companyPosts = [
      { id: "o1", companyHandle: "@co", at: at(39), kind: "release", releaseId: "r1", evidenceId: "o:s" },
      { id: "o2", companyHandle: "@co", at: at(150), kind: "release", releaseId: "r2", evidenceId: "o:s" },
      { id: "o3", companyHandle: "@other", at: at(60), kind: "release", releaseId: "r3", evidenceId: "o:s" },
    ];
    raw.sources.push({ id: "o:s", source: "Company", at: at(39), excerpt: "Release.", url: null });
    return raw;
  };
  assert.equal(extract(base()).company.verdict, "QUIET");
  const partial = base();
  partial.employment = { ...partial.employment!, complete: false };
  assert.equal(extract(partial).company.verdict, "UNKNOWN");
  const atStart = base();
  atStart.companyPosts[0] = { ...atStart.companyPosts[0], at: at(40) };
  atStart.employment = { ...atStart.employment!, complete: false };
  assert.equal(extract(atStart).company.verdict, "SHIPPED");
  assert.equal(extract(kai()).company.verdict, "NO PRIOR CO");
  const unknown = kai();
  unknown.employmentKnown = false;
  assert.equal(extract(unknown).company.verdict, "UNKNOWN");
});

test("peer: excludes self/coworker/generic/unrelated, dedupes author, counts before max 2", () => {
  const raw = mara();
  const post = "mara:post:186";
  const peer = (id: string, authorId: string, extra: Partial<RawPeer> = {}): RawPeer => ({
    id,
    authorId,
    authorRole: "Engineer (fictional)",
    company: "Co " + authorId + " (fictional)",
    at: at(187),
    postId: post,
    comment: "Comment " + id,
    kind: "substantive_question",
    coworker: false,
    evidenceId: id + ":proof",
    ...extra,
  });
  raw.peers = [
    peer("p1", "a1"),
    peer("p2", "a1", { kind: "specific_feedback" }),
    peer("p3", "a2", { kind: "specific_feedback" }),
    peer("p4", "a3"),
    peer("p5", "mara"),
    peer("p6", "a4", { coworker: true }),
    peer("p7", "a5", { kind: "generic" }),
    peer("p8", "a6", { postId: "not-a-post" }),
    peer("p9", "a7", { evidenceId: "missing" }),
  ];
  for (const pe of raw.peers)
    if (pe.evidenceId !== "missing")
      raw.sources.push({ id: pe.evidenceId, source: "X", at: pe.at, excerpt: pe.comment, url: null });
  const core = extract(raw);
  assert.equal(core.vouches.n, 3);
  assert.equal(core.vouches.replies.length, 2);
  assert.deepEqual(core.vouches.replies.map((r) => r.id), ["p1", "p3"]);
  assert.deepEqual(core.vouches.companies.length, 3);
  assert.deepEqual(core.vouches.praise.map((r) => [r.id, r.kind]), [["p7", "praise"]]);
  assert.ok(core.badges.includes("PEER FEEDBACK"));
  assert.equal(core.tweets[0].id, post);
  validatePrepared({ ...core, ...template(core) });
});

/**
 * Build a generic peer reply on Mara's hero post with its proof source.
 * @param raw candidate that receives the proof source
 * @param id reply ID
 * @param authorId reply author
 * @param extra field overrides
 * @returns the raw peer reply
 */
function praisePeer(raw: RawCandidate, id: string, authorId: string, extra: Partial<RawPeer> = {}): RawPeer {
  const pe: RawPeer = {
    id,
    authorId,
    authorRole: "Engineer",
    company: "Co " + authorId,
    at: at(187),
    postId: "mara:post:186",
    comment: "Praise " + id,
    kind: "generic",
    coworker: false,
    evidenceId: id + ":proof",
    ...extra,
  };
  raw.sources.push({ id: pe.evidenceId, source: "X", at: pe.at, excerpt: pe.comment, url: null });
  return pe;
}

test("praise: eligible generic replies kept; coworker, self, duplicate, unrelated and unproven excluded", () => {
  const raw = mara();
  raw.peers = [
    praisePeer(raw, "g1", "b1"),
    praisePeer(raw, "g2", "b1"),
    praisePeer(raw, "g3", "b2", { coworker: true }),
    praisePeer(raw, "g4", "mara"),
    praisePeer(raw, "g5", "b3", { postId: "not-a-post" }),
    { ...praisePeer(raw, "g6", "b4"), evidenceId: "missing" },
    praisePeer(raw, "g7", "b5", { at: at(186) }),
  ];
  const core = extract(raw);
  assert.deepEqual(core.vouches.praise.map((r) => r.id), ["g7", "g1"]);
  assert.deepEqual(core.vouches.praise[1], {
    id: "g1",
    who: "Engineer",
    co: "Co b1",
    on: clip(MARA_HERO, 90),
    text: "Praise g1",
    kind: "praise",
    evidenceIds: ["g1:proof", "mara:post:186:source"],
  });
  assert.equal(core.vouches.n, 0);
  assert.deepEqual(core.vouches.replies, []);
  assert.ok(!core.badges.includes("PEER FEEDBACK"));
  validatePrepared({ ...core, ...template(core) });
});

test("praise: an author with feedback appears only in replies", () => {
  const raw = mara();
  raw.peers = [
    praisePeer(raw, "g1", "b1", { at: at(186) }),
    praisePeer(raw, "f1", "b1", { kind: "specific_feedback" }),
    praisePeer(raw, "g2", "b2"),
  ];
  const core = extract(raw);
  assert.deepEqual(core.vouches.replies.map((r) => r.id), ["f1"]);
  assert.deepEqual(core.vouches.praise.map((r) => r.id), ["g2"]);
  assert.equal(core.vouches.n, 1);
});

test("praise: capped at 3 in date then id order", () => {
  const raw = mara();
  raw.peers = [
    praisePeer(raw, "g5", "b5"),
    praisePeer(raw, "g4", "b4"),
    praisePeer(raw, "g3", "b3"),
    praisePeer(raw, "g2", "b2", { at: at(186) }),
    praisePeer(raw, "g1", "b1"),
  ];
  assert.deepEqual(extract(raw).vouches.praise.map((r) => r.id), ["g2", "g1", "g3"]);
});

test("praise: never changes n, badges, scores, coverage, details, timeline or tweets", () => {
  for (const base of buildSamples()) {
    const without = structuredClone(base);
    without.peers = without.peers.filter((pe) => pe.kind !== "generic");
    const a = extract(base);
    const b = extract(without);
    assert.ok(a.vouches.praise.length > 0, base.id);
    assert.deepEqual(b.vouches.praise, [], base.id);
    for (const key of ["sig", "coverage", "signalDetails", "signalRefs", "badges", "timeline", "tweets", "headline"] as const)
      assert.deepEqual(a[key], b[key], base.id + " " + key);
    assert.deepEqual({ ...a.vouches, praise: [] }, b.vouches, base.id);
  }
});

test("praise: live rows carry no praise", () => {
  const raw = mara();
  raw.mode = "live";
  raw.window = null;
  for (const s of raw.sources) s.url = "https://example.com/" + encodeURIComponent(s.id);
  raw.peers = [praisePeer(raw, "g1", "b1")];
  raw.sources[raw.sources.length - 1].url = "https://example.com/g1";
  assert.deepEqual(extract(raw).vouches.praise, []);
});

test("evidence: every ref resolves and aggregates chain to sources", () => {
  for (const raw of [kai(), mara(), dani()]) {
    const p = prepared(raw);
    validatePrepared(p);
    for (const k of SIGNAL_KEYS) {
      const agg = p.evidence[p.signalRefs[k][0]];
      assert.equal(agg.kind, "aggregate");
      assert.ok(agg.sourceIds.length > 0);
      for (const s of agg.sourceIds) assert.equal(p.evidence[s].kind, "source");
    }
    assert.ok(p.timeline.length >= 2 && p.timeline.length <= 5);
    assert.ok(!p.badges.includes("SIMULATED WORK") && !p.badges.includes("RETRIEVED WORK"));
  }
  assert.equal(prepared(mara()).headline, "187-day zero-like demo streak · Project 0");
  assert.equal(prepared(kai()).headline, "4 documented releases · Project 0");
});

test("evidence: measured zero is covered with an aggregate; unobserved is not", () => {
  const raw = build({ id: "z", role: "eng", streak: 0, activeDays: 5, releases: 0, owned: 1, hero: "" });
  raw.observedCoverage.online = false;
  const p = prepared(raw);
  validatePrepared(p);
  assert.equal(p.coverage.launches, true);
  assert.equal(p.sig.launches, 0);
  assert.match(p.evidence["z:metric:launches"].claim, /bounded observed zero/);
  assert.equal(p.coverage.online, false);
  assert.equal(p.signalDetails.online.observed, null);
  assert.deepEqual(p.signalRefs.online, []);
});

test("validatePrepared throws on broken refs, score range, mixed modes, duplicate sources", () => {
  const ok = prepared(mara());
  const clone = () => structuredClone(ok);
  const broken = clone();
  broken.copyRefs.dm = ["nope"];
  assert.throws(() => validatePrepared(broken), /unresolved ref nope/);
  const range = clone();
  range.sig.online = 101;
  assert.throws(() => validatePrepared(range), /out of range/);
  const mixed = clone();
  mixed.evidence["mara:post:0:source"].provenance = "retrieved";
  assert.throws(() => validatePrepared(mixed), /mixed modes/);
  const url = clone();
  url.evidence["mara:post:0:source"].url = "https://example.com";
  assert.throws(() => validatePrepared(url), /synthetic evidence has url/);
  const agg = clone();
  agg.evidence["mara:metric:launches"].sourceIds.push("ghost");
  assert.throws(() => validatePrepared(agg), /unresolved ref ghost/);
  const unobs = clone();
  unobs.coverage.online = false;
  assert.throws(() => validatePrepared(unobs), /unobserved online/);
  const dup = mara();
  dup.sources.push({ ...dup.sources[0] });
  assert.throws(() => extract(dup), /Duplicate source id/);
  const praised = prepared(buildSamples().find((r) => r.id === "mara")!);
  validatePrepared(praised);
  const many = structuredClone(praised);
  many.vouches.praise = [0, 1, 2, 3].map((i) => ({ ...praised.vouches.praise[0], id: "g" + i }));
  assert.throws(() => validatePrepared(many), /praise missing or over limit/);
  const ghost = structuredClone(praised);
  ghost.vouches.praise[0].evidenceIds = ["ghost-praise"];
  assert.throws(() => validatePrepared(ghost), /unresolved ref ghost-praise in praise/);
  const absent = structuredClone(praised) as unknown as { vouches: Record<string, unknown> };
  delete absent.vouches.praise;
  assert.throws(() => validatePrepared(absent as unknown as Prepared), /praise missing/);
});

test("live: resilience/online unobserved, no missing-as-zero, urls kept, retrieved provenance", () => {
  const raw: RawCandidate = {
    id: "live:ada",
    name: "Ada Example",
    handle: "Ada Example",
    role: "eng",
    mode: "live",
    socials: { x: null, github: null, site: "https://example.com/ada" },
    topics: ["devtools"],
    sources: [
      { id: "live:ada:src:0", source: "Web", at: null, excerpt: "Ada Example maintains the sync library and published v2.", url: "https://example.com/ada/sync" },
      { id: "live:ada:src:1", source: "Web", at: null, excerpt: "No url here.", url: null },
    ],
    posts: [],
    projects: [
      { id: "live:ada:project:0", title: "Sync library", type: "repository", at: null, owner: true, original: true, shipped: true, releaseId: null, evidenceIds: ["live:ada:src:0"] },
    ],
    employment: null,
    employmentKnown: false,
    companyPosts: [],
    peers: [],
    ownGitHubSummary: null,
    observedCoverage: { resilience: true, launches: true, online: true, ownership: true },
    window: null,
  };
  const p = prepared(raw);
  validatePrepared(p);
  assert.deepEqual(p.coverage, { resilience: false, launches: false, online: false, ownership: true });
  assert.equal(p.sig.ownership, 25);
  assert.equal(p.signalDetails.launches.observed, null);
  assert.equal(p.evidence["live:ada:src:0"].url, "https://example.com/ada/sync");
  assert.equal(p.evidence["live:ada:src:0"].provenance, "retrieved");
  assert.equal(p.evidence["live:ada:src:1"], undefined);
  assert.equal(p.company.verdict, "UNKNOWN");
  assert.deepEqual(p.tweets, []);
  assert.ok(p.badges.includes("RETRIEVED WORK"));
  const none = structuredClone(raw);
  none.projects = [];
  const q = prepared(none);
  validatePrepared(q);
  assert.ok(SIGNAL_KEYS.every((k) => q.coverage[k] === false));
});

test("A3 edge vectors: counts, company verdict and vouches match", () => {
  for (const c of buildEdgeCases()) {
    const core = extract(c.raw);
    for (const k of SIGNAL_KEYS)
      assert.equal(core.signalDetails[k].observed, c.expect.counts[k], c.name + " " + k);
    assert.equal(core.company.verdict, c.expect.verdict, c.name);
    assert.equal(core.vouches.n, c.expect.vouches, c.name);
    validatePrepared({ ...core, ...template(core) });
  }
});

test("A3 samples: golden vectors on heroes and every extended row validates", () => {
  const golden: Record<string, number[]> = {
    kai: [40, 100, 90, 100],
    mara: [100, 25, 94, 75],
    dani: [20, 100, 60, 100],
  };
  for (const raw of buildSamples()) assert.deepEqual(vec(raw), golden[raw.id], raw.id);
  for (const raw of buildExtendedSamples()) validatePrepared(prepared(raw));
  const m = prepared(buildSamples().find((r) => r.id === "mara")!);
  assert.equal(m.vouches.n, 2);
  assert.equal(m.company.verdict, "NO PRIOR CO");
  assert.match(m.dm, /replay debugger trace a duplicate queue job/);
  const k = extract(buildSamples().find((r) => r.id === "kai")!);
  assert.equal(k.company.verdict, "SHIPPED");
  assert.equal(k.signalDetails.launches.observed, 4);
});

test("pfp: sample rows carry their avatar file; live rows never get one", () => {
  const want: Record<string, string | null> = {
    kai: "/avatars/8159657.jpg",
    mara: "/avatars/4350178.jpg",
    dani: "/avatars/7562313.jpg",
    ines: null,
    ren: "/avatars/6652928.jpg",
    tomas: "/avatars/7322232.jpg",
    yara: null,
  };
  assert.deepEqual(
    Object.fromEntries(buildExtendedSamples().map((raw) => [raw.id, extract(raw).pfp])),
    want,
  );
  const live: RawCandidate = { ...kai(), id: "live:kai", mode: "live", pfp: "/avatars/8159657.jpg" };
  assert.equal(extract(live).pfp, null);
  for (const row of PREVIEW) assert.equal(row.pfp, want[row.id]);
});
