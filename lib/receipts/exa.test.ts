/**
 * Stub tests for the live Exa adapter. All URLs are invented example.com pages;
 * fetch is always stubbed and no provider call happens.
 * Author: qdrtech
 * Date: 2026-12-21
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { discoverLive, normalizeExa, outputSchema } from "./exa";
import type { DiscoveryRequest } from "./types";

const REQ: DiscoveryRequest = {
  role: "eng",
  intent: "local-first developer tools; sync/retries",
  interests: ["local-first", "retries", "payments"],
  limit: 5,
};

const PAGE_TEXT =
  "Replay Debugger: a local-first sync tool.\n\nBuilt and maintained by Ada Example.\n\nThe replay debugger   records every sync attempt so a\nduplicate retry execution can be isolated offline. Profile: https://example.com/ada";

/**
 * Builds a valid structured work item for the stub page.
 * @param over - Field overrides.
 * @returns One `people[]` entry.
 */
function person(over: Record<string, string> = {}): Record<string, string> {
  return {
    name: "Ada Example",
    profile_url: "https://example.com/ada",
    work_url: "https://example.com/replay-debugger",
    work_title: "Replay Debugger",
    excerpt:
      "The replay debugger records every sync attempt so a duplicate retry execution can be isolated offline.",
    claim: "Built a local-first replay debugger for sync retries.",
    work_kind: "project",
    attribution: "Built and maintained by Ada Example.",
    ...over,
  };
}

/**
 * Builds a stub Exa /search body in the documented shape.
 * @param people - Structured people entries.
 * @param results - Retrieved pages.
 * @returns The body.
 */
function body(
  people: unknown[],
  results: unknown[] = [
    {
      id: "doc-1",
      url: "https://example.com/replay-debugger",
      title: "Replay Debugger",
      author: null,
      publishedDate: "2026-11-02T00:00:00.000Z",
      text: PAGE_TEXT,
    },
  ],
): Record<string, unknown> {
  return {
    requestId: "req-1",
    results,
    output: {
      content: { people },
      grounding: [
        {
          field: "people[0].work_url",
          citations: [{ url: "https://example.com/replay-debugger", title: "Replay Debugger" }],
          confidence: "high",
        },
      ],
    },
  };
}

test("valid result normalizes to one live RawCandidate with unknown coverage", () => {
  const [c, ...rest] = normalizeExa(body([person()]), REQ);
  assert.equal(rest.length, 0);
  assert.equal(c.mode, "live");
  assert.equal(c.role, "eng");
  assert.equal(c.name, "Ada Example");
  assert.equal(c.handle, "Ada Example");
  assert.match(c.id, /^live-ada-example-[0-9a-f]{8}$/);
  assert.deepEqual(c.socials, { x: null, github: null, site: "https://example.com/ada" });
  assert.deepEqual(c.topics, ["local-first"]);
  assert.deepEqual(c.sources, [
    {
      id: `${c.id}:src:work`,
      source: "Web",
      at: "2026-11-02T00:00:00.000Z",
      excerpt:
        "The replay debugger records every sync attempt so a duplicate retry execution can be isolated offline.",
      url: "https://example.com/replay-debugger",
    },
  ]);
  assert.equal(c.projects.length, 1);
  assert.equal(c.projects[0].type, "product");
  assert.deepEqual(c.projects[0].evidenceIds, [`${c.id}:src:work`]);
  assert.equal(c.projects[0].owner, null);
  assert.equal(c.projects[0].shipped, null);
  assert.deepEqual(c.observedCoverage, {
    resilience: false,
    launches: false,
    online: false,
    ownership: false,
  });
  assert.deepEqual([c.posts, c.peers, c.companyPosts], [[], [], []]);
  assert.equal(c.employment, null);
  assert.equal(c.employmentKnown, false);
  assert.equal(c.window, null);
});

test("mismatched excerpt is dropped", () => {
  const out = normalizeExa(
    body([person({ excerpt: "Ada single-handedly scaled sync to ten million users worldwide." })]),
    REQ,
  );
  assert.deepEqual(out, []);
});

test("missing attribution is dropped", () => {
  assert.deepEqual(normalizeExa(body([person({ attribution: "" })]), REQ), []);
  assert.deepEqual(
    normalizeExa(body([person({ attribution: "Maintained by Grace Other." })]), REQ),
    [],
  );
  assert.deepEqual(
    normalizeExa(body([person({ name: "Grace Other", attribution: "Built and maintained by Ada Example." })]), REQ),
    [],
  );
});

test("page author metadata counts as attribution", () => {
  const pages = [
    {
      url: "https://example.com/replay-debugger",
      title: "Replay Debugger",
      author: "Ada Example",
      text: PAGE_TEXT.replace("Built and maintained by Ada Example.", ""),
    },
  ];
  const out = normalizeExa(body([person({ attribution: "" })], pages), REQ);
  assert.equal(out.length, 1);
  assert.equal(out[0].sources[0].at, null);
});

test("work URL not among retrieved pages is dropped", () => {
  const out = normalizeExa(
    body([person({ work_url: "https://example.com/guessed-url" })]),
    REQ,
  );
  assert.deepEqual(out, []);
});

test("duplicate work URL keeps only the first item", () => {
  const out = normalizeExa(
    body([person(), person({ work_url: "https://example.com/replay-debugger/", name: "Ada Example" })]),
    REQ,
  );
  assert.equal(out.length, 1);
});

test("unverified profile URL is not exposed", () => {
  const out = normalizeExa(
    body([person({ profile_url: "https://example.com/someone-else" })]),
    REQ,
  );
  assert.equal(out.length, 1);
  assert.equal(out[0].socials.site, null);
});

test("missing or malformed output throws LIVE_FAILED", () => {
  const noOutput = { requestId: "r", results: [] };
  assert.throws(() => normalizeExa(noOutput, REQ), { code: "LIVE_FAILED" });
  assert.throws(() => normalizeExa({ results: [], output: { content: "not json" } }, REQ), {
    code: "LIVE_FAILED",
  });
  assert.throws(() => normalizeExa({ output: { content: { people: [] } } }, REQ), {
    code: "LIVE_FAILED",
  });
  assert.throws(() => normalizeExa(null, REQ), { code: "LIVE_FAILED" });
});

test("string-encoded output content is parsed", () => {
  const b = body([person()]);
  (b.output as Record<string, unknown>).content = JSON.stringify({ people: [person()] });
  assert.equal(normalizeExa(b, REQ).length, 1);
});

test("more than five supported results are capped at five", () => {
  const people = [];
  const results = [];
  for (let i = 0; i < 7; i++) {
    const name = `Author ${i}`;
    const url = `https://example.com/work-${i}`;
    const excerpt = `Work item ${i} replays every sync attempt for offline debugging.`;
    people.push(
      person({ name, work_url: url, excerpt, attribution: `Written by ${name}.`, profile_url: "" }),
    );
    results.push({ url, title: `Work ${i}`, text: `Written by ${name}. ${excerpt}` });
  }
  const out = normalizeExa(body(people, results), REQ);
  assert.equal(out.length, 5);
  assert.deepEqual(
    out.map((c) => c.name),
    ["Author 0", "Author 1", "Author 2", "Author 3", "Author 4"],
  );
  assert.equal(normalizeExa(body(people, results), { ...REQ, limit: 2 }).length, 2);
});

test("outputSchema stays within Exa limits of 10 properties and 2 nesting levels", () => {
  const items = outputSchema.properties.people.items;
  assert.equal(1 + Object.keys(items.properties).length, 9);
  assert.deepEqual([...items.required].sort(), Object.keys(items.properties).sort());
});

/**
 * Runs a test body with stubbed env and fetch, then restores both.
 * @param env - Env values to set; undefined deletes the key.
 * @param fetchStub - Replacement for globalThis.fetch.
 * @param fn - Test body.
 */
async function withStubs(
  env: Record<string, string | undefined>,
  fetchStub: typeof fetch,
  fn: () => Promise<void>,
): Promise<void> {
  const saved = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  const savedFetch = globalThis.fetch;
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  globalThis.fetch = fetchStub;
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

test("missing key gives LIVE_UNAVAILABLE without calling fetch", async () => {
  let calls = 0;
  const stub = (async () => {
    calls++;
    throw new Error("must not be called");
  }) as unknown as typeof fetch;
  await withStubs({ RECEIPTS_LIVE: "1", EXA_API_KEY: undefined }, stub, async () => {
    await assert.rejects(discoverLive(REQ), { code: "LIVE_UNAVAILABLE" });
  });
  await withStubs({ RECEIPTS_LIVE: undefined, EXA_API_KEY: "test-key" }, stub, async () => {
    await assert.rejects(discoverLive(REQ), { code: "LIVE_UNAVAILABLE" });
  });
  assert.equal(calls, 0);
});

test("timeout gives LIVE_TIMEOUT", async () => {
  const stub = (async () => {
    throw new DOMException("The operation timed out.", "TimeoutError");
  }) as unknown as typeof fetch;
  await withStubs({ RECEIPTS_LIVE: "1", EXA_API_KEY: "test-key" }, stub, async () => {
    await assert.rejects(discoverLive(REQ), { code: "LIVE_TIMEOUT" });
  });
});

test("provider error status hides the body", async () => {
  const stub = (async () =>
    new Response("secret provider detail", { status: 500 })) as unknown as typeof fetch;
  await withStubs({ RECEIPTS_LIVE: "1", EXA_API_KEY: "test-key" }, stub, async () => {
    await assert.rejects(discoverLive(REQ), (e: Error & { code?: string }) => {
      assert.equal(e.code, "LIVE_FAILED");
      assert.ok(!e.message.includes("secret"));
      return true;
    });
  });
  const denied = (async () => new Response("no", { status: 401 })) as unknown as typeof fetch;
  await withStubs({ RECEIPTS_LIVE: "1", EXA_API_KEY: "test-key" }, denied, async () => {
    await assert.rejects(discoverLive(REQ), { code: "LIVE_UNAVAILABLE" });
  });
});

test("one bounded request with the documented body and normalized output", async () => {
  const seen: { url: string; init: RequestInit }[] = [];
  const stub = (async (url: string, init: RequestInit) => {
    seen.push({ url, init });
    return new Response(JSON.stringify(body([person()])), { status: 200 });
  }) as unknown as typeof fetch;
  await withStubs({ RECEIPTS_LIVE: "1", EXA_API_KEY: "test-key" }, stub, async () => {
    const out = await discoverLive(REQ);
    assert.equal(out.length, 1);
  });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].url, "https://api.exa.ai/search");
  assert.ok(seen[0].init.signal instanceof AbortSignal);
  const sent = JSON.parse(String(seen[0].init.body));
  assert.equal(sent.type, "auto");
  assert.equal(sent.numResults, 10);
  assert.deepEqual(sent.contents, { text: true });
  assert.deepEqual(sent.excludeDomains, ["x.com", "twitter.com"]);
  assert.equal(sent.outputSchema.type, "object");
  assert.equal("category" in sent, false);
  assert.match(sent.query, /local-first developer tools/);
});
