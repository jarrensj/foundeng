/**
 * Tests for analyzing one pasted profile. All URLs are invented example pages;
 * fetch is always stubbed and no provider call happens.
 * Author: qdrtech
 * Date: 2026-12-21
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeProfile, parseAnalyzeRequest } from "./analyze";
import { liveCallsSpent, MatchError } from "./match";
import type { AnalyzeRequest } from "./types";

const BALANCED = { resilience: 25, launches: 25, online: 25, ownership: 25 };
const ON = {
  RECEIPTS_LIVE: "1",
  EXA_API_KEY: "test-key",
  RECEIPTS_LIVE_TOKEN: undefined,
  RECEIPTS_LIVE_MAX: "1000",
};
const OFF = { ...ON, RECEIPTS_LIVE: undefined, EXA_API_KEY: undefined };

const ADA_URL = "https://ada.example.com/work/replay";
const ADA_TEXT =
  "Replay: a local-first sync tool. Devtools for offline apps. Built and maintained by Ada Example. The replay debugger records every sync attempt so a duplicate retry can be isolated offline.";
const BOB_URL = "https://blog.example.org/bob/queues";
const BOB_TEXT = "Queues at scale, written by Bob Example. Bob Example wrote a sync queue for payments.";

/**
 * Build a stub Exa /search body with Bob (other host) first and Ada second.
 * @returns the body
 */
function exaBody(): Record<string, unknown> {
  return {
    requestId: "req-1",
    results: [
      { url: BOB_URL, title: "Queues", author: "Bob Example", publishedDate: null, text: BOB_TEXT },
      {
        url: ADA_URL,
        title: "Replay",
        author: null,
        publishedDate: "2026-11-02T00:00:00.000Z",
        text: ADA_TEXT,
      },
    ],
    output: {
      content: {
        people: [
          {
            name: "Bob Example",
            profile_url: "",
            work_url: BOB_URL,
            work_title: "Queues at scale",
            excerpt: "Bob Example wrote a sync queue for payments.",
            claim: "Wrote a sync queue.",
            work_kind: "article",
            attribution: "written by Bob Example",
          },
          {
            name: "Ada Example",
            profile_url: "",
            work_url: ADA_URL,
            work_title: "Replay: local-first sync debugger",
            excerpt:
              "The replay debugger records every sync attempt so a duplicate retry can be isolated offline.",
            claim: "Built a replay debugger for sync retries.",
            work_kind: "project",
            attribution: "Built and maintained by Ada Example.",
          },
        ],
      },
    },
  };
}

/**
 * Build a request with defaults.
 * @param over field overrides
 * @returns a validated-shape AnalyzeRequest
 */
function req(over: Partial<AnalyzeRequest> = {}): AnalyzeRequest {
  return {
    profile: "https://www.ada.example.com/work/replay",
    role: "eng",
    intent: "offline sync engine for devtools",
    interests: ["local-first", "payments"],
    weights: BALANCED,
    ...over,
  };
}

type FetchStub = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Run a body with stubbed env and fetch, then restore both.
 * @param env env values to set; undefined deletes the key
 * @param stub replacement for globalThis.fetch
 * @param fn test body
 */
async function withLive(
  env: Record<string, string | undefined>,
  stub: FetchStub,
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

/**
 * Make a fetch stub that counts calls and records request bodies.
 * @param res response factory
 * @returns the stub and its recorded bodies
 */
function recorder(res: () => Promise<Response>): { stub: FetchStub; bodies: Record<string, unknown>[] } {
  const bodies: Record<string, unknown>[] = [];
  return {
    bodies,
    stub: async (_url, init) => {
      bodies.push(JSON.parse(String(init.body)));
      return res();
    },
  };
}

/**
 * Assert that a promise rejects with a MatchError code.
 * @param p promise to check
 * @param code expected error code
 */
async function rejectsCode(p: Promise<unknown>, code: string): Promise<void> {
  await assert.rejects(p, (e: unknown) => e instanceof MatchError && e.code === code);
}

test("parseAnalyzeRequest trims the profile and reuses match validation", () => {
  const r = parseAnalyzeRequest({
    profile: "  Ada Example  ",
    role: "eng",
    intent: " sync ",
    interests: [" local-first "],
    weights: BALANCED,
  });
  assert.deepEqual(r, {
    profile: "Ada Example",
    role: "eng",
    intent: "sync",
    interests: ["local-first"],
    weights: BALANCED,
  });
});

test("parseAnalyzeRequest rejects a missing, empty, overlong or non-http profile", () => {
  const base = { role: "eng", weights: BALANCED };
  for (const profile of [undefined, 7, "", "   ", "a".repeat(301), "ftp://ada.example.com"]) {
    assert.throws(
      () => parseAnalyzeRequest({ ...base, profile }),
      (e: unknown) => e instanceof MatchError && e.code === "INVALID_REQUEST",
      String(profile).slice(0, 20),
    );
  }
  assert.throws(
    () => parseAnalyzeRequest({ profile: "Ada Example", role: "bad", weights: BALANCED }),
    (e: unknown) => e instanceof MatchError && e.code === "INVALID_REQUEST",
  );
  assert.equal(parseAnalyzeRequest({ ...base, profile: "a".repeat(300) }).profile.length, 300);
});

test("x.com and twitter.com links give unsupported_source with no fetch and no cap spent", async () => {
  const { stub, bodies } = recorder(async () => new Response(JSON.stringify(exaBody())));
  for (const env of [ON, OFF]) {
    await withLive(env, stub, async () => {
      for (const profile of [
        "https://x.com/ada",
        "twitter.com/ada",
        "https://mobile.twitter.com/ada/status/1",
        "http://WWW.X.COM/ada",
        "https://x.com./ada",
        "x.com./ada",
        "TWITTER.COM./a",
        "mobile.twitter.com/a",
        "www.x.com/a",
      ]) {
        const before = liveCallsSpent();
        const res = await analyzeProfile(req({ profile }));
        assert.equal(liveCallsSpent(), before, profile);
        assert.equal(res.candidate, null);
        assert.equal(res.meta.status, "unsupported_source");
        assert.match(res.meta.message ?? "", /site, GitHub profile or full name/);
        assert.deepEqual(res.fit, {
          matched: [],
          missing: ["local-first", "payments", "devtools", "sync"],
        });
      }
    });
  }
  assert.equal(bodies.length, 0);
});

test("flag off gives LIVE_UNAVAILABLE with no fetch and no cap spent", async () => {
  const { stub, bodies } = recorder(async () => new Response(JSON.stringify(exaBody())));
  const before = liveCallsSpent();
  await withLive(OFF, stub, () => rejectsCode(analyzeProfile(req()), "LIVE_UNAVAILABLE"));
  await withLive({ ...ON, EXA_API_KEY: undefined }, stub, () =>
    rejectsCode(analyzeProfile(req()), "LIVE_UNAVAILABLE"),
  );
  assert.equal(liveCallsSpent(), before);
  assert.equal(bodies.length, 0);
});

test("a URL with a verified person gives ok, only the pasted page's person, drawer fields and fit", async () => {
  const { stub, bodies } = recorder(async () => new Response(JSON.stringify(exaBody())));
  await withLive(ON, stub, async () => {
    const res = await analyzeProfile(req());
    assert.equal(bodies.length, 1);
    assert.deepEqual(bodies[0].includeDomains, ["ada.example.com"]);
    assert.equal(bodies[0].excludeDomains, undefined);
    assert.match(String(bodies[0].query), /https:\/\/www\.ada\.example\.com\/work\/replay/);

    assert.equal(res.meta.status, "ok");
    assert.equal(res.meta.schemaVersion, "1");
    assert.match(res.meta.dataVersion, /^live-/);
    const c = res.candidate;
    assert.ok(c);
    assert.equal(c.name, "Ada Example");
    assert.equal(c.mode, "live");
    assert.equal(c.score, null);
    assert.deepEqual(c.overlap, ["local-first", "devtools", "sync"]);
    for (const k of [
      "headline", "socials", "topics", "sig", "coverage", "signalDetails", "signalRefs",
      "company", "timeline", "badges", "vouches", "tweets", "evidence", "tldr", "dm",
      "questions", "copyRefs", "copySource",
    ] as const)
      assert.ok(c[k] !== undefined, k);
    const src = `${c.id}:src:work`;
    assert.equal(c.evidence[src].url, ADA_URL);
    assert.deepEqual(res.fit, {
      matched: [
        { topic: "local-first", evidenceIds: [src] },
        { topic: "sync", evidenceIds: [src] },
      ],
      missing: ["payments", "devtools"],
    });
  });
});

test("a URL keeps a person whose work sits under its path and drops everyone else", async () => {
  const { stub } = recorder(async () => new Response(JSON.stringify(exaBody())));
  await withLive(ON, stub, async () => {
    const under = await analyzeProfile(req({ profile: "http://ada.example.com/work/" }));
    assert.equal(under.meta.status, "ok");
    assert.equal(under.candidate?.name, "Ada Example");
    const other = await analyzeProfile(req({ profile: "https://ada.example.com/blog" }));
    assert.equal(other.meta.status, "not_found");
    assert.equal(other.candidate, null);
    const prefix = await analyzeProfile(req({ profile: "https://ada.example.com/wo" }));
    assert.equal(prefix.meta.status, "not_found");
  });
});

/**
 * Build a stub Exa body with one person on one GitHub repo page.
 * @param owner GitHub owner and lowercase first name
 * @param name person name
 * @returns the body
 */
function githubBody(owner: string, name: string): Record<string, unknown> {
  const url = `https://github.com/${owner}/queue`;
  return {
    results: [{ url, title: "queue", author: null, text: `queue by ${name}. A durable queue library.` }],
    output: {
      content: {
        people: [
          {
            name,
            profile_url: `https://github.com/${owner}`,
            work_url: url,
            work_title: "queue",
            excerpt: "",
            claim: "Wrote a durable queue.",
            work_kind: "project",
            attribution: `queue by ${name}`,
          },
        ],
      },
    },
  };
}

test("a GitHub paste keeps only that GitHub owner", async () => {
  const bob = recorder(async () => new Response(JSON.stringify(githubBody("bob", "Bob Example"))));
  await withLive(ON, bob.stub, async () => {
    const res = await analyzeProfile(req({ profile: "https://github.com/ada" }));
    assert.equal(res.meta.status, "not_found");
    assert.equal(res.candidate, null);
  });
  assert.deepEqual(bob.bodies[0].includeDomains, ["github.com"]);
  const ada = recorder(async () => new Response(JSON.stringify(githubBody("ada", "Ada Example"))));
  await withLive(ON, ada.stub, async () => {
    const res = await analyzeProfile(req({ profile: "github.com/Ada/other-repo" }));
    assert.equal(res.meta.status, "ok");
    assert.equal(res.candidate?.name, "Ada Example");
  });
});

test("fit matches whole words only: async is not sync, google is not go", async () => {
  const body = exaBody();
  const people = (body.output as { content: { people: Record<string, string>[] } }).content.people;
  const results = body.results as Record<string, unknown>[];
  results[1].text =
    "Built and maintained by Ada Example. An async replay queue that ships google cloud logs offline.";
  people[1].work_title = "Async replay";
  people[1].excerpt = "An async replay queue that ships google cloud logs offline.";
  const { stub } = recorder(async () => new Response(JSON.stringify(body)));
  await withLive(ON, stub, async () => {
    const res = await analyzeProfile(req({ intent: "", interests: ["sync", "go", "replay queue"] }));
    assert.equal(res.meta.status, "ok");
    const c = res.candidate;
    assert.ok(c);
    assert.deepEqual(c.topics, ["replay queue"]);
    assert.deepEqual(c.overlap, ["replay queue"]);
    assert.deepEqual(res.fit, {
      matched: [{ topic: "replay queue", evidenceIds: [`${c.id}:src:work`] }],
      missing: ["sync", "go"],
    });
  });
});

test("a name keeps only the person with that name", async () => {
  const { stub, bodies } = recorder(async () => new Response(JSON.stringify(exaBody())));
  await withLive(ON, stub, async () => {
    const res = await analyzeProfile(req({ profile: "ada   EXAMPLE" }));
    assert.equal(res.meta.status, "ok");
    assert.equal(res.candidate?.name, "Ada Example");
    assert.equal(bodies[0].includeDomains, undefined);
    assert.match(String(bodies[0].query), /ada {3}EXAMPLE/);
  });
});

test("a name with no matching person gives not_found and an honest message", async () => {
  const { stub } = recorder(async () => new Response(JSON.stringify(exaBody())));
  await withLive(ON, stub, async () => {
    const res = await analyzeProfile(req({ profile: "Carol Example" }));
    assert.equal(res.candidate, null);
    assert.equal(res.meta.status, "not_found");
    assert.match(res.meta.message ?? "", /does not mean the person has none/);
    assert.deepEqual(res.fit, {
      matched: [],
      missing: ["local-first", "payments", "devtools", "sync"],
    });
  });
});

test("the cap is spent once per call and a spent cap gives LIVE_UNAVAILABLE with no fetch", async () => {
  const { stub, bodies } = recorder(async () => new Response(JSON.stringify(exaBody())));
  await withLive(ON, stub, async () => {
    const before = liveCallsSpent();
    await analyzeProfile(req());
    assert.equal(liveCallsSpent(), before + 1);
    await analyzeProfile(req({ profile: "Carol Example" }));
    assert.equal(liveCallsSpent(), before + 2);
  });
  assert.equal(bodies.length, 2);
  await withLive({ ...ON, RECEIPTS_LIVE_MAX: "0" }, stub, () =>
    rejectsCode(analyzeProfile(req()), "LIVE_UNAVAILABLE"),
  );
  assert.equal(bodies.length, 2);
});

test("provider failures map to LIVE_TIMEOUT, LIVE_FAILED and LIVE_UNAVAILABLE", async () => {
  await withLive(
    ON,
    async () => {
      throw new DOMException("timed out", "TimeoutError");
    },
    () => rejectsCode(analyzeProfile(req()), "LIVE_TIMEOUT"),
  );
  await withLive(ON, async () => new Response("secret", { status: 500 }), () =>
    rejectsCode(analyzeProfile(req()), "LIVE_FAILED"),
  );
  await withLive(ON, async () => new Response("no", { status: 401 }), () =>
    rejectsCode(analyzeProfile(req()), "LIVE_UNAVAILABLE"),
  );
});

test("an injected search replaces Exa, and its uncoded errors become LIVE_FAILED", async () => {
  await withLive(ON, async () => assert.fail("fetch must not run"), async () => {
    const res = await analyzeProfile(req({ profile: "Ada Example" }), { search: async () => [] });
    assert.equal(res.meta.status, "not_found");
    await rejectsCode(
      analyzeProfile(req(), {
        search: async () => {
          throw new Error("boom");
        },
      }),
      "LIVE_FAILED",
    );
  });
});
