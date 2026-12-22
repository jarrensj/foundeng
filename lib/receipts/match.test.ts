/**
 * Tests for request validation and match composition. Owned by A1.
 * Author: qdrtech
 * Date: 2026-12-21
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { executeMatch, loadSnapshot, MatchError, mixedEnabled, parseRequest } from "./match";
import type { MatchRequest, RawCandidate, Weights } from "./types";
import prepared from "./prepared.json";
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

test("balanced local-first eng returns Kai 83, Mara 74, Ines 59 on prepared stage", async () => {
  const res = await executeMatch(req({ intent: "local-first" }));
  assert.deepEqual(
    res.candidates.map((c) => [c.id, c.score]),
    [["kai", 83], ["mara", 74], ["ines", 59]],
  );
  assert.deepEqual(res.candidates[0].overlap, ["local-first"]);
  assert.equal(res.meta.stage, "prepared");
  assert.equal(res.meta.dataMode, "synthetic");
  assert.equal(res.meta.dataVersion, "prepared-v1");
  assert.equal(res.meta.intentStatus, "matched");
  assert.equal(res.meta.schemaVersion, "1");
});

test("grit-max eng puts Mara 89 ahead of Kai 57", async () => {
  const res = await executeMatch(req({ weights: GRIT }));
  assert.deepEqual(
    res.candidates.map((c) => [c.id, c.score]),
    [["mara", 89], ["ines", 60], ["kai", 57], ["ren", 27], ["tomas", 22]],
  );
  assert.equal(res.meta.intentStatus, "none");
});

test("manual 100/25/25/25 gives Mara 85 and Kai 64", async () => {
  const res = await executeMatch(
    req({ weights: { resilience: 100, launches: 25, online: 25, ownership: 25 } }),
  );
  assert.deepEqual(
    res.candidates.map((c) => [c.id, c.score]),
    [["mara", 85], ["kai", 64], ["ines", 60], ["ren", 34], ["tomas", 30]],
  );
});

test("gtm returns only gtm rows, Dani 70 first", async () => {
  const res = await executeMatch(req({ role: "gtm" }));
  assert.deepEqual(
    res.candidates.map((c) => [c.id, c.score]),
    [["dani", 70], ["yara", 60]],
  );
});

test("all-zero weights fall back to balanced", async () => {
  const res = await executeMatch(
    req({ weights: { resilience: 0, launches: 0, online: 0, ownership: 0 } }),
  );
  assert.deepEqual(res.candidates.map((c) => c.score), [83, 74, 59, 52, 50]);
});

test("unrelated explicit interest returns empty no_match", async () => {
  const res = await executeMatch(req({ interests: ["underwater basket weaving"] }));
  assert.deepEqual(res.candidates, []);
  assert.equal(res.meta.intentStatus, "no_match");
});

test("unknown intent text returns role pool with honest message", async () => {
  const res = await executeMatch(req({ intent: "something else entirely" }));
  assert.equal(res.candidates.length, 5);
  assert.equal(res.meta.intentStatus, "unrecognized");
  assert.ok(res.meta.message);
});

const PAGE_TEXT =
  "Replay Debugger: a local-first sync tool.\n\nBuilt and maintained by Ada Example.\n\nThe replay debugger records every sync attempt so a duplicate retry execution can be isolated offline.";

/**
 * Build a stub Exa search body with one supported work item.
 * @returns the response body
 */
function exaBody(): Record<string, unknown> {
  return {
    requestId: "req-1",
    results: [
      {
        id: "doc-1",
        url: "https://example.com/replay-debugger",
        title: "Replay Debugger",
        author: null,
        publishedDate: "2026-11-02T00:00:00.000Z",
        text: PAGE_TEXT,
      },
    ],
    output: {
      content: {
        people: [
          {
            name: "Ada Example",
            profile_url: "https://example.com/ada",
            work_url: "https://example.com/replay-debugger",
            work_title: "Replay Debugger",
            excerpt:
              "The replay debugger records every sync attempt so a duplicate retry execution can be isolated offline.",
            claim: "Built a local-first replay debugger for sync retries.",
            work_kind: "project",
            attribution: "Built and maintained by Ada Example.",
          },
        ],
      },
      grounding: [],
    },
  };
}

/**
 * Run a body with stubbed live env and fetch, then restore both.
 * @param env env values to set; undefined deletes the key
 * @param stub replacement for globalThis.fetch
 * @param fn test body
 */
async function withLive(
  env: Record<string, string | undefined>,
  stub: (...args: unknown[]) => Promise<Response>,
  fn: () => Promise<void>,
): Promise<void> {
  const saved = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  const savedFetch = globalThis.fetch;
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  globalThis.fetch = stub as unknown as typeof fetch;
  try {
    await fn();
  } finally {
    globalThis.fetch = savedFetch;
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

const ON = {
  RECEIPTS_LIVE: "1",
  EXA_API_KEY: "test-key",
  RECEIPTS_LIVE_TOKEN: undefined,
  RECEIPTS_LIVE_MAX: "1000",
};

/**
 * Assert that a promise rejects with a MatchError code.
 * @param p promise to check
 * @param code expected error code
 */
async function rejectsCode(p: Promise<unknown>, code: string): Promise<void> {
  await assert.rejects(p, (e: unknown) => e instanceof MatchError && e.code === code);
}

test("live without env gives LIVE_UNAVAILABLE and makes no fetch", async () => {
  let calls = 0;
  await withLive(
    { ...ON, RECEIPTS_LIVE: undefined, EXA_API_KEY: undefined },
    async () => {
      calls++;
      return new Response("{}");
    },
    () => rejectsCode(executeMatch(req({ mode: "live" })), "LIVE_UNAVAILABLE"),
  );
  assert.equal(calls, 0);
});

test("live maps provider failures to LIVE_FAILED, LIVE_TIMEOUT, LIVE_UNAVAILABLE", async () => {
  await withLive(ON, async () => new Response("secret", { status: 500 }), () =>
    rejectsCode(executeMatch(req({ mode: "live" })), "LIVE_FAILED"),
  );
  await withLive(
    ON,
    async () => {
      throw new DOMException("timed out", "TimeoutError");
    },
    () => rejectsCode(executeMatch(req({ mode: "live" })), "LIVE_TIMEOUT"),
  );
  await withLive(ON, async () => new Response("no", { status: 401 }), () =>
    rejectsCode(executeMatch(req({ mode: "live" })), "LIVE_UNAVAILABLE"),
  );
  await withLive(ON, async () => new Response("{}", { status: 200 }), () =>
    rejectsCode(executeMatch(req({ mode: "live" })), "LIVE_FAILED"),
  );
});

test("live returns validated live candidates with live meta", async () => {
  await withLive(ON, async () => new Response(JSON.stringify(exaBody())), async () => {
    const res = await executeMatch(
      req({ mode: "live", interests: ["local-first"], intent: "sync retries" }),
    );
    assert.equal(res.candidates.length, 1);
    const c = res.candidates[0];
    assert.equal(c.mode, "live");
    assert.deepEqual(c.overlap, ["local-first"]);
    assert.equal(res.meta.stage, "live");
    assert.equal(res.meta.dataMode, "live");
    assert.equal(res.meta.requestedMode, "live");
    assert.equal(res.meta.intentStatus, "live");
    assert.match(res.meta.dataVersion, /^live-/);
    assert.equal(res.meta.message, undefined);
    for (const e of Object.values(c.evidence)) assert.equal(e.provenance, "retrieved");
  });
});

test("live with no supported work returns empty list and honest message", async () => {
  const empty = { ...exaBody(), output: { content: { people: [] }, grounding: [] } };
  await withLive(ON, async () => new Response(JSON.stringify(empty)), async () => {
    const res = await executeMatch(req({ mode: "live" }));
    assert.deepEqual(res.candidates, []);
    assert.equal(res.meta.message, "No attributable work found.");
  });
});

test("executeMatch does not mutate the prepared snapshot", async () => {
  const before = JSON.stringify(prepared);
  await executeMatch(req({ weights: GRIT, interests: ["devtools"] }));
  assert.equal(JSON.stringify(prepared), before);
});

test("live token: missing or wrong gives 503 without fetch, right token reaches fetch", async () => {
  let calls = 0;
  const stub = async () => {
    calls++;
    return new Response(JSON.stringify(exaBody()));
  };
  const env = { ...ON, RECEIPTS_LIVE_TOKEN: "s3cret-token" };
  await withLive(env, stub, async () => {
    await rejectsCode(executeMatch(req({ mode: "live" })), "LIVE_UNAVAILABLE");
    await rejectsCode(
      executeMatch(req({ mode: "live" }), { liveToken: "wrong" }),
      "LIVE_UNAVAILABLE",
    );
    await rejectsCode(
      executeMatch(req({ mode: "live" }), { liveToken: "s3cret-tokeX" }),
      "LIVE_UNAVAILABLE",
    );
    assert.equal(calls, 0);
    const res = await executeMatch(req({ mode: "live" }), { liveToken: "s3cret-token" });
    assert.equal(calls, 1);
    assert.equal(res.candidates.length, 1);
  });
});

test("live cap: RECEIPTS_LIVE_MAX reached gives 503 without fetch", async () => {
  let calls = 0;
  const stub = async () => {
    calls++;
    return new Response(JSON.stringify(exaBody()));
  };
  await withLive({ ...ON, RECEIPTS_LIVE_MAX: "0" }, stub, () =>
    rejectsCode(executeMatch(req({ mode: "live" })), "LIVE_UNAVAILABLE"),
  );
  assert.equal(calls, 0);
  await withLive(ON, stub, async () => {
    await executeMatch(req({ mode: "live" }));
  });
  assert.equal(calls, 1);
});

test("synthetic mode ignores the live token", async () => {
  await withLive({ ...ON, RECEIPTS_LIVE_TOKEN: "s3cret-token" }, async () => {
    throw new Error("fetch must not run");
  }, async () => {
    const res = await executeMatch(req());
    assert.equal(res.meta.stage, "prepared");
  });
});

/**
 * Deep-copy the real snapshot for a mutation test.
 * @returns a mutable snapshot copy
 */
function snapCopy(): { version?: string; mode: string; candidates: { id: string; mode: string }[] } {
  return JSON.parse(JSON.stringify(prepared));
}

test("loadSnapshot accepts the real snapshot as prepared", () => {
  const pool = loadSnapshot(prepared);
  assert.equal(pool.stage, "prepared");
  assert.equal(pool.version, "prepared-v1");
  assert.equal(pool.items.length, 7);
});

test("loadSnapshot falls back to preview on a broken envelope or row", () => {
  const noVersion = snapCopy();
  delete noVersion.version;
  const blankVersion = { ...snapCopy(), version: "  " };
  const liveEnvelope = { ...snapCopy(), mode: "live" };
  const liveRow = snapCopy();
  liveRow.candidates[1].mode = "live";
  const dupIds = snapCopy();
  dupIds.candidates[1].id = dupIds.candidates[0].id;
  const empty = { ...snapCopy(), candidates: [] };
  const livePrefixId = snapCopy();
  livePrefixId.candidates[0].id = "live-" + livePrefixId.candidates[0].id;
  const badRow = snapCopy();
  (badRow.candidates[0] as Record<string, unknown>).sig = null;
  const cases: unknown[] = [
    null,
    [],
    noVersion,
    blankVersion,
    liveEnvelope,
    liveRow,
    dupIds,
    empty,
    livePrefixId,
    { ...snapCopy(), candidates: "x" },
    badRow,
  ];
  for (const c of cases) {
    const pool = loadSnapshot(c);
    assert.equal(pool.stage, "preview");
    assert.equal(pool.version, "preview-v1");
    assert.equal(pool.items, PREVIEW);
  }
});

/**
 * Build a live raw candidate with one cited project.
 * @param id candidate ID
 * @param owned whether the project counts as owned shipped work
 * @returns a live RawCandidate
 */
function liveRaw(id: string, owned: boolean): RawCandidate {
  const src = id + ":src:0";
  return {
    id,
    name: "Example " + id,
    handle: "Example " + id,
    role: "eng",
    mode: "live",
    socials: { x: null, github: null, site: null },
    topics: ["devtools"],
    sources: [
      {
        id: src,
        source: "Web",
        at: null,
        excerpt: "Example " + id + " maintains the sync library.",
        url: "https://example.com/" + id,
      },
    ],
    posts: [],
    projects: [
      {
        id: id + ":project:0",
        title: "Sync library",
        type: "repository",
        at: null,
        owner: owned,
        original: owned,
        shipped: owned,
        releaseId: null,
        evidenceIds: [src],
      },
    ],
    employment: null,
    employmentKnown: false,
    companyPosts: [],
    peers: [],
    ownGitHubSummary: null,
    observedCoverage: { resilience: false, launches: false, online: false, ownership: owned },
    window: null,
  };
}

test("live keeps provider order and sets scores without sorting", async () => {
  await withLive(ON, async () => {
    throw new Error("fetch must not run");
  }, async () => {
    const res = await executeMatch(req({ mode: "live" }), {
      discover: async () => [liveRaw("live-b", false), liveRaw("live-a", true)],
    });
    assert.deepEqual(res.candidates.map((c) => c.id), ["live-b", "live-a"]);
    assert.equal(res.candidates[0].score, null);
    assert.equal(typeof res.candidates[1].score, "number");
    assert.equal(res.candidates[1].score, 25);
  });
});

const NO_FETCH = async (): Promise<Response> => {
  throw new Error("fetch must not run");
};

/**
 * Build a stub live provider that counts its calls.
 * @param rows rows to return, or an error to throw
 * @returns the provider and a call counter
 */
function stubDiscover(rows: RawCandidate[] | Error): {
  discover: () => Promise<RawCandidate[]>;
  calls: () => number;
} {
  let n = 0;
  return {
    discover: async () => {
      n++;
      if (rows instanceof Error) throw rows;
      return rows;
    },
    calls: () => n,
  };
}

/**
 * Build an error that carries a wire error code, as exa.ts throws.
 * @param code wire error code
 * @returns the error
 */
function coded(code: string): Error {
  return Object.assign(new Error("provider said no"), { code });
}

const LOCAL_FIRST = { intent: "local-first sync" };

test("mixed: flag off gives synthetic only and no live call", async () => {
  const live = stubDiscover([liveRaw("live-b", false)]);
  await withLive({ ...ON, RECEIPTS_LIVE: undefined }, NO_FETCH, async () => {
    const r = req(LOCAL_FIRST);
    assert.equal(mixedEnabled(r), false);
    const res = await executeMatch(r, { mixed: mixedEnabled(r), discover: live.discover });
    assert.deepEqual(res.candidates.map((c) => c.id), ["kai", "mara", "ines"]);
    assert.equal(res.meta.dataMode, "synthetic");
    assert.equal(res.meta.stage, "prepared");
    assert.equal(res.meta.live, undefined);
  });
  await withLive({ ...ON, EXA_API_KEY: undefined }, NO_FETCH, async () => {
    assert.equal(mixedEnabled(req(LOCAL_FIRST)), false);
  });
  assert.equal(live.calls(), 0);
});

test("mixed: flag on plus intent ranks synthetic first, then unscored live rows in provider order", async () => {
  const live = stubDiscover([liveRaw("live-b", false), liveRaw("live-a", false)]);
  await withLive(ON, NO_FETCH, async () => {
    const r = req(LOCAL_FIRST);
    assert.equal(mixedEnabled(r), true);
    const res = await executeMatch(r, { mixed: true, discover: live.discover });
    assert.deepEqual(res.candidates.map((c) => c.id), ["kai", "mara", "ines", "live-b", "live-a"]);
    assert.deepEqual(res.candidates.map((c) => c.score), [83, 74, 59, null, null]);
    assert.deepEqual(res.candidates.map((c) => c.mode), ["synthetic", "synthetic", "synthetic", "live", "live"]);
    assert.equal(res.meta.requestedMode, "synthetic");
    assert.equal(res.meta.dataMode, "mixed");
    assert.equal(res.meta.stage, "mixed");
    assert.equal(res.meta.intentStatus, "matched");
    assert.match(res.meta.dataVersion, /^prepared-v1\+live-/);
    assert.deepEqual(res.meta.live, { status: "ok", count: 2 });
    assert.equal(res.meta.message, undefined);
  });
  assert.equal(live.calls(), 1);
});

test("mixed: interests alone also turn mixed mode on", async () => {
  await withLive(ON, NO_FETCH, async () => {
    assert.equal(mixedEnabled(req({ interests: ["devtools"] })), true);
    assert.equal(mixedEnabled(req({ intent: "x", mode: "live" })), false);
  });
});

test("mixed: flag on plus empty intent makes no live call", async () => {
  const live = stubDiscover([liveRaw("live-b", false)]);
  await withLive(ON, NO_FETCH, async () => {
    assert.equal(mixedEnabled(req()), false);
    const plain = await executeMatch(req(), { mixed: mixedEnabled(req()), discover: live.discover });
    assert.equal(plain.meta.live, undefined);
    const forced = await executeMatch(req(), { mixed: true, discover: live.discover });
    assert.deepEqual(forced.meta.live, { status: "off", count: 0 });
    assert.equal(forced.meta.dataMode, "synthetic");
    assert.ok(forced.candidates.every((c) => c.mode === "synthetic"));
  });
  assert.equal(live.calls(), 0);
});

test("mixed: live failure returns synthetic results with live status and message", async () => {
  const cases: [Error, string][] = [
    [coded("LIVE_UNAVAILABLE"), "unavailable"],
    [coded("LIVE_TIMEOUT"), "timeout"],
    [coded("LIVE_FAILED"), "failed"],
    [new Error("boom"), "failed"],
  ];
  await withLive(ON, NO_FETCH, async () => {
    for (const [err, status] of cases) {
      const res = await executeMatch(req(LOCAL_FIRST), {
        mixed: true,
        discover: stubDiscover(err).discover,
      });
      assert.deepEqual(res.candidates.map((c) => c.id), ["kai", "mara", "ines"]);
      assert.equal(res.meta.dataMode, "synthetic");
      assert.equal(res.meta.stage, "prepared");
      assert.equal(res.meta.intentStatus, "matched");
      assert.deepEqual(res.meta.live, { status, count: 0 });
      assert.equal(
        res.meta.message,
        "Live search was unavailable for this request; showing simulated results only.",
      );
    }
  });
});

test("mixed: unrecognized intent keeps both messages", async () => {
  await withLive(ON, NO_FETCH, async () => {
    const res = await executeMatch(req({ intent: "zzz unknown" }), {
      mixed: true,
      discover: stubDiscover(coded("LIVE_TIMEOUT")).discover,
    });
    assert.equal(res.meta.intentStatus, "unrecognized");
    assert.equal(
      res.meta.message,
      "No exact demo topic recognized; showing role pool. Live search was unavailable for this request; showing simulated results only.",
    );
  });
});

test("mixed: cap reached gives synthetic only without a live call", async () => {
  const live = stubDiscover([liveRaw("live-b", false)]);
  await withLive({ ...ON, RECEIPTS_LIVE_MAX: "0" }, NO_FETCH, async () => {
    const res = await executeMatch(req(LOCAL_FIRST), { mixed: true, discover: live.discover });
    assert.deepEqual(res.candidates.map((c) => c.id), ["kai", "mara", "ines"]);
    assert.deepEqual(res.meta.live, { status: "unavailable", count: 0 });
    assert.match(res.meta.message ?? "", /Live search was unavailable/);
  });
  assert.equal(live.calls(), 0);
});

test("mixed: needs no live token", async () => {
  const live = stubDiscover([liveRaw("live-b", false)]);
  await withLive({ ...ON, RECEIPTS_LIVE_TOKEN: "s3cret-token" }, NO_FETCH, async () => {
    const res = await executeMatch(req(LOCAL_FIRST), { mixed: true, discover: live.discover });
    assert.deepEqual(res.meta.live, { status: "ok", count: 1 });
    assert.equal(res.candidates.at(-1)?.id, "live-b");
  });
  assert.equal(live.calls(), 1);
});

test("mixed: live IDs without the live prefix get it, so they never collide with synthetic IDs", async () => {
  await withLive(ON, NO_FETCH, async () => {
    const res = await executeMatch(req(LOCAL_FIRST), {
      mixed: true,
      discover: stubDiscover([liveRaw("kai", false)]).discover,
    });
    assert.deepEqual(res.candidates.map((c) => c.id), ["kai", "mara", "ines", "live-kai"]);
  });
});

test("mixed: explicit live mode ignores mixed and stays live only, token-gated", async () => {
  const live = stubDiscover([liveRaw("live-b", false), liveRaw("live-a", true)]);
  await withLive({ ...ON, RECEIPTS_LIVE_TOKEN: "s3cret-token" }, NO_FETCH, async () => {
    await rejectsCode(
      executeMatch(req({ ...LOCAL_FIRST, mode: "live" }), { mixed: true, discover: live.discover }),
      "LIVE_UNAVAILABLE",
    );
    const res = await executeMatch(req({ ...LOCAL_FIRST, mode: "live" }), {
      mixed: true,
      liveToken: "s3cret-token",
      discover: live.discover,
    });
    assert.deepEqual(res.candidates.map((c) => c.id), ["live-b", "live-a"]);
    assert.equal(res.meta.dataMode, "live");
    assert.equal(res.meta.stage, "live");
    assert.equal(res.meta.live, undefined);
  });
  assert.equal(live.calls(), 1);
});
