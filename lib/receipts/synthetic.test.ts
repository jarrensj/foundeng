/**
 * Tests for the fictional raw corpus: counts derived from raw events per spec
 * 6.1, window boundaries, stable unique IDs, resolvable proof refs, null URLs.
 * Author: qdrtech
 * Date: 2026-12-21
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { RawCandidate, SignalKey } from "./types";
import {
  WINDOW_FROM,
  WINDOW_UNTIL,
  buildEdgeCases,
  buildExtendedSamples,
  buildSamples,
  type EdgeExpect,
} from "./synthetic";

const DAY = 86_400_000;

/**
 * Tests whether a timestamp lies in [from, until).
 * @returns True when inside the half-open interval.
 */
function within(when: string, from: string, until: string): boolean {
  const t = Date.parse(when);
  return t >= Date.parse(from) && t < Date.parse(until);
}

/**
 * Longest run of consecutive UTC days.
 * @param isoDates Timestamps.
 * @returns Longest run length.
 */
function longestRun(isoDates: string[]): number {
  const days = [...new Set(isoDates.map((x) => Date.parse(x.slice(0, 10) + "T00:00:00Z")))].sort((a, b) => a - b);
  let max = 0;
  let run = 0;
  let prev = NaN;
  for (const d of days) {
    run = d - prev === DAY ? run + 1 : 1;
    max = Math.max(max, run);
    prev = d;
  }
  return max;
}

/**
 * Derives observed counts, company verdict and vouch count from raw events
 * the way spec 6.1 describes.
 * @param raw Raw candidate.
 * @returns Expectation-shaped result.
 */
function derive(raw: RawCandidate): EdgeExpect {
  const w = raw.window!;
  const ids = new Set(raw.sources.map((s) => s.id));
  const seen = new Set<string>();
  const posts = raw.posts.filter((p) => {
    if (seen.has(p.id)) return false;
    seen.add(p.id);
    return ids.has(p.evidenceId) && p.original && within(p.at, w.from, w.until);
  });
  const resilience = longestRun(posts.filter((p) => p.kind === "demo" && p.likes === 0).map((p) => p.at));
  const online = new Set(posts.filter((p) => p.kind === "demo" || p.kind === "work").map((p) => p.at.slice(0, 10))).size;
  const projects = raw.projects.filter(
    (p) =>
      p.owner === true &&
      p.original === true &&
      p.shipped === true &&
      p.at !== null &&
      within(p.at, w.from, w.until) &&
      p.evidenceIds.length > 0 &&
      p.evidenceIds.every((e) => ids.has(e)),
  );
  const ownership = new Set(projects.map((p) => p.id)).size;
  const launches = new Set(projects.map((p) => p.releaseId).filter((r) => r !== null)).size;
  const c = raw.observedCoverage;
  const counts: Record<SignalKey, number | null> = {
    resilience: c.resilience ? resilience : null,
    launches: c.launches ? launches : null,
    online: c.online ? online : null,
    ownership: c.ownership ? ownership : null,
  };
  let verdict: EdgeExpect["verdict"];
  const e = raw.employment;
  if (raw.employmentKnown && e === null) verdict = "NO PRIOR CO";
  else if (e === null) verdict = "UNKNOWN";
  else {
    const shipped = raw.companyPosts.some(
      (cp) => cp.kind === "release" && cp.releaseId !== null && cp.companyHandle === e.handle && ids.has(cp.evidenceId) && within(cp.at, e.from, e.until),
    );
    verdict = shipped ? "SHIPPED" : e.complete ? "QUIET" : "UNKNOWN";
  }
  const postIds = new Set(posts.map((p) => p.id));
  const authors = new Set(
    raw.peers
      .filter(
        (p) =>
          postIds.has(p.postId) &&
          p.authorId !== raw.id &&
          !p.coworker &&
          (p.kind === "substantive_question" || p.kind === "specific_feedback") &&
          ids.has(p.evidenceId),
      )
      .map((p) => p.authorId),
  );
  return { counts, verdict, vouches: authors.size };
}

/**
 * Lists every evidence reference a raw candidate makes.
 * @returns Referenced source IDs.
 */
function refs(raw: RawCandidate): string[] {
  return [
    ...raw.posts.map((p) => p.evidenceId),
    ...raw.projects.flatMap((p) => p.evidenceIds),
    ...raw.companyPosts.map((p) => p.evidenceId),
    ...raw.peers.map((p) => p.evidenceId),
  ];
}

const byId = (id: string) => buildSamples().find((c) => c.id === id)!;

test("window is the fixed 200-day UTC window", () => {
  assert.equal(WINDOW_FROM, "2026-06-04T00:00:00.000Z");
  assert.equal(WINDOW_UNTIL, "2026-12-21T00:00:00.000Z");
  assert.equal((Date.parse(WINDOW_UNTIL) - Date.parse(WINDOW_FROM)) / DAY, 200);
  for (const c of buildSamples()) assert.deepEqual([c.window?.from, c.window?.until], [WINDOW_FROM, WINDOW_UNTIL]);
});

test("hero counts derived from raw events match spec 5", () => {
  const expected: Record<string, number[]> = {
    kai: [72, 4, 180, 4],
    mara: [187, 1, 188, 3],
    dani: [36, 4, 120, 4],
  };
  const samples = buildSamples();
  assert.deepEqual(samples.map((c) => c.id), ["kai", "mara", "dani"]);
  for (const c of samples) {
    const { counts } = derive(c);
    assert.deepEqual([counts.resilience, counts.launches, counts.online, counts.ownership], expected[c.id], c.id);
  }
});

test("extended pool keeps heroes first and derives supporting counts", () => {
  const all = buildExtendedSamples();
  assert.deepEqual(all.slice(0, 3), buildSamples());
  assert.deepEqual(
    all.map((c) => c.role).sort(),
    ["eng", "eng", "eng", "eng", "eng", "gtm", "gtm"],
  );
  const expected: Record<string, number[]> = {
    ines: [110, 2, 150, 2],
    ren: [20, 2, 140, 3],
    tomas: [8, 3, 90, 3],
    yara: [60, 2, 160, 3],
  };
  for (const c of all.slice(3)) {
    const d = derive(c);
    assert.deepEqual([d.counts.resilience, d.counts.launches, d.counts.online, d.counts.ownership], expected[c.id], c.id);
    assert.equal(d.verdict, "UNKNOWN");
    const ids = new Set(c.sources.map((s) => s.id));
    for (const r of refs(c)) assert.ok(ids.has(r), c.id + " missing " + r);
    for (const s of c.sources) assert.equal(s.url, null);
  }
  assert.equal(new Set(all.map((c) => c.id)).size, all.length);
});

test("company verdicts and vouches derived from raw events", () => {
  assert.deepEqual(
    buildSamples().map((c) => [c.id, derive(c).verdict, derive(c).vouches]),
    [
      ["kai", "SHIPPED", 0],
      ["mara", "NO PRIOR CO", 2],
      ["dani", "QUIET", 1],
    ],
  );
  const kai = byId("kai");
  const credited = kai.companyPosts.filter((p) => p.kind === "release" && within(p.at, kai.employment!.from, kai.employment!.until));
  assert.deepEqual([...new Set(credited.map((p) => p.releaseId))], ["demo_co:release:1"]);
  assert.equal(credited.length, 2);
});

test("Mara peer replies include each exclusion case", () => {
  const mara = byId("mara");
  const onHero = mara.peers.filter((p) => p.postId === "mara:post:186");
  assert.ok(onHero.some((p) => p.kind === "generic"));
  assert.ok(onHero.some((p) => p.coworker));
  assert.ok(onHero.some((p) => p.authorId === mara.id));
  assert.ok(mara.peers.some((p) => !mara.posts.some((x) => x.id === p.postId)));
  const authors = onHero.map((p) => p.authorId);
  assert.ok(authors.length > new Set(authors).size);
});

test("each hero has believable praise from distinct new authors on their own posts", () => {
  const want: Record<string, string[]> = {
    kai: ["kai:peer:1", "kai:peer:2"],
    mara: ["mara:peer:4", "mara:peer:8"],
    dani: ["dani:peer:2", "dani:peer:3"],
  };
  for (const c of buildSamples()) {
    const praise = c.peers.filter((p) => p.kind === "generic");
    assert.deepEqual(praise.map((p) => p.id), want[c.id], c.id);
    const feedbackAuthors = new Set(c.peers.filter((p) => p.kind !== "generic").map((p) => p.authorId));
    const authors = praise.map((p) => p.authorId);
    assert.equal(new Set(authors).size, authors.length, c.id);
    for (const p of praise) {
      assert.ok(!feedbackAuthors.has(p.authorId), p.id);
      assert.ok(c.posts.some((x) => x.id === p.postId), p.id);
      assert.equal(p.coworker, false, p.id);
      assert.ok(p.authorRole.length > 0, p.id);
      const proof = c.sources.find((s) => s.id === p.evidenceId);
      assert.deepEqual([proof?.url, proof?.at, proof?.excerpt], [null, p.at, p.comment], p.id);
    }
  }
});

test("edge fixtures derive their declared expectations", () => {
  const cases = buildEdgeCases();
  assert.ok(cases.length >= 4);
  for (const c of cases) assert.deepEqual(derive(c.raw), c.expect, c.name);
  const days = cases[0].raw;
  assert.ok(days.posts.some((p) => p.at === WINDOW_FROM));
  assert.ok(days.posts.some((p) => p.at === WINDOW_UNTIL));
  assert.ok(days.projects.some((p) => p.at === WINDOW_UNTIL));
});

test("IDs are unique per kind and stable across builds", () => {
  const a = buildSamples();
  assert.deepEqual(a, buildSamples());
  assert.equal(new Set(a.map((c) => c.id)).size, a.length);
  for (const c of a) {
    for (const list of [c.sources, c.posts, c.projects, c.companyPosts, c.peers]) {
      const ids = list.map((x) => x.id);
      assert.equal(new Set(ids).size, ids.length, c.id);
    }
  }
  for (const c of buildEdgeCases()) {
    const ids = c.raw.sources.map((x) => x.id);
    assert.equal(new Set(ids).size, ids.length, c.raw.id);
  }
});

test("every hero evidence ref resolves to a source of the same candidate", () => {
  for (const c of buildSamples()) {
    const ids = new Set(c.sources.map((s) => s.id));
    for (const r of refs(c)) assert.ok(ids.has(r), c.id + " missing " + r);
  }
});

test("hero events lie inside the window", () => {
  for (const c of buildSamples()) {
    for (const x of [...c.posts, ...c.projects, ...c.companyPosts, ...c.peers, ...c.sources])
      assert.ok(x.at !== null && within(x.at, WINDOW_FROM, WINDOW_UNTIL), c.id + " " + x.id);
  }
});

test("all data is synthetic with null URLs, plain names and no demo or fictional labels", () => {
  for (const c of [...buildSamples(), ...buildEdgeCases().map((e) => e.raw)]) {
    assert.equal(c.mode, "synthetic");
    assert.deepEqual(c.socials, { x: null, github: null, site: null });
    for (const s of c.sources) assert.equal(s.url, null, s.id);
    assert.doesNotMatch(c.handle, /demo|fictional|simulated/i, c.id);
    for (const p of c.peers) if (p.company !== null) {
      assert.ok(p.company.trim().length > 0, p.id);
      assert.doesNotMatch(p.company, /demo|fictional|simulated/i, p.id);
    }
    const texts = [
      ...c.sources.map((s) => s.excerpt),
      ...c.posts.map((p) => p.text),
      ...c.peers.flatMap((p) => [p.authorRole, p.company ?? ""]),
    ];
    for (const t of texts) assert.doesNotMatch(t, /fictional|simulated/i);
  }
});

test("hero proof sources carry the stage facts", () => {
  const src = (c: RawCandidate, id: string) => c.sources.find((s) => s.id === id)?.excerpt ?? "";
  const mara = byId("mara");
  assert.match(src(mara, "mara:post:186:source"), /duplicate queue job after a retry/);
  assert.match(src(mara, "mara:project:0:trace"), /idempotency key ik_7f3a/);
  const kai = byId("kai");
  assert.match(src(kai, "kai:project:0:notes"), /v1\.0\.0/);
  assert.equal(kai.projects[0].releaseId, "kai:release:0");
  assert.match(src(byId("dani"), "dani:project:0:teardown"), /variant A/);
  const demoTexts = mara.posts.filter((p) => p.kind === "demo").map((p) => p.text.replace(/^Day \d+: /, ""));
  assert.ok(new Set(demoTexts).size >= 10);
});
