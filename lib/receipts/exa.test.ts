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

test("paraphrased excerpt passes with a real page snippet, never the paraphrase", () => {
  const paraphrase = "Ada single-handedly scaled sync to ten million users worldwide.";
  const out = normalizeExa(body([person({ excerpt: paraphrase, attribution: "" })]), REQ);
  assert.equal(out.length, 1);
  const excerpt = out[0].sources[0].excerpt;
  assert.notEqual(excerpt, paraphrase);
  assert.ok(excerpt.includes("Ada Example"));
  assert.ok(PAGE_TEXT.replace(/\s+/g, " ").includes(excerpt));
  assert.ok(excerpt.length <= 240);
});

test("a highlight that names the person is used as the excerpt", () => {
  const pages = [
    {
      url: "https://example.com/replay-debugger",
      title: "Replay Debugger",
      text: "",
      highlights: ["Ada Example wrote the replay debugger for offline sync."],
    },
  ];
  const out = normalizeExa(body([person({ excerpt: "A paraphrase from the model." })], pages), REQ);
  assert.equal(out.length, 1);
  assert.equal(out[0].sources[0].excerpt, "Ada Example wrote the replay debugger for offline sync.");
});

test("name absent from the page is rejected", () => {
  assert.deepEqual(normalizeExa(body([person({ name: "Grace Other" })]), REQ), []);
  assert.deepEqual(normalizeExa(body([person({ name: "Ada" + "pter" })]), REQ), []);
});

test("company or generic names are rejected even when on the page", () => {
  const text = "Acme Labs Inc ships the replay debugger. Unknown author. Ada Example helped.";
  const pages = [{ url: "https://example.com/replay-debugger", title: "Replay", text }];
  for (const name of ["Acme Labs Inc", "Unknown", "", "The replay debugger"])
    assert.deepEqual(normalizeExa(body([person({ name })], pages), REQ), [], name);
  assert.equal(normalizeExa(body([person()], pages), REQ).length, 1);
});

test("page author metadata ties the name to the page", () => {
  const pages = [
    {
      url: "https://example.com/replay-debugger",
      title: "Replay Debugger",
      author: "Ada Example",
      text: "The replay debugger records every sync attempt so a duplicate retry can be isolated.",
    },
  ];
  const out = normalizeExa(body([person({ attribution: "", excerpt: "paraphrase" })], pages), REQ);
  assert.equal(out.length, 1);
  assert.equal(out[0].sources[0].at, null);
  assert.ok(pages[0].text.startsWith(out[0].sources[0].excerpt));
});

test("GitHub owner whose handle equals the name is kept", () => {
  const pages = [
    {
      url: "https://github.com/adaex/replay",
      title: "adaex/replay",
      text: "replay: a local-first sync debugger that records retries.",
    },
  ];
  const out = normalizeExa(
    body(
      [
        person({
          name: "adaex",
          work_url: "https://github.com/adaex/replay/",
          profile_url: "https://github.com/adaex",
          excerpt: "Ada built a sync debugger.",
        }),
      ],
      pages,
    ),
    REQ,
  );
  assert.equal(out.length, 1);
  assert.equal(out[0].name, "adaex");
  assert.equal(out[0].socials.site, "https://github.com/adaex");
  assert.equal(out[0].sources[0].source, "GitHub");
  assert.equal(out[0].sources[0].excerpt, pages[0].text);
  assert.equal(out[0].projects[0].type, "repository");
  const other = normalizeExa(
    body(
      [person({ name: "adaex", work_url: "https://github.com/adaex/replay", profile_url: "https://github.com/someone" })],
      pages,
    ),
    REQ,
  );
  assert.deepEqual(other, []);
});

test("GitHub owner rule rejects a name that is not the owner and not on the page", () => {
  const pages = [
    {
      url: "https://github.com/vercel/next.js",
      title: "vercel/next.js: The React Framework",
      text: "Next.js is a React framework for building full-stack web applications.",
    },
  ];
  const out = normalizeExa(
    body(
      [
        person({
          name: "Jane Doe",
          work_url: "https://github.com/vercel/next.js",
          profile_url: "https://github.com/vercel",
          excerpt: "Jane built Next.js.",
        }),
      ],
      pages,
    ),
    REQ,
  );
  assert.deepEqual(out, []);
});

test("GitHub owner rule keeps a non-owner name that is also in the page text", () => {
  const pages = [
    {
      url: "https://github.com/adaex/replay",
      title: "adaex/replay",
      text: "replay: a sync debugger. Maintained by Ada Example.",
    },
  ];
  const out = normalizeExa(
    body([person({ work_url: "https://github.com/adaex/replay", profile_url: "https://github.com/adaex" })], pages),
    REQ,
  );
  assert.equal(out.length, 1);
  assert.equal(out[0].socials.site, "https://github.com/adaex");
});

test("product, company and single-word names are rejected even when on the page", () => {
  const text = "Supabase and Acme Robotics use the Replay Debugger. Docs by vercel.";
  const pages = [{ url: "https://example.com/replay-debugger", title: "Replay Debugger", text }];
  for (const name of ["Supabase", "Docs", "vercel", "Replay", "Replay Debugger"])
    assert.deepEqual(normalizeExa(body([person({ name })], pages), REQ), [], name);
  const company = [{ ...pages[0], title: "Acme Robotics | Replay Debugger" }];
  assert.deepEqual(normalizeExa(body([person({ name: "Acme Robotics" })], company), REQ), []);
});

test("a name only in the page title is rejected", () => {
  const pages = [
    {
      url: "https://example.com/replay-debugger",
      title: "Grace Other",
      text: "The replay debugger records every sync attempt for offline debugging.",
    },
  ];
  assert.deepEqual(
    normalizeExa(body([person({ name: "Grace Other", work_title: "Replay Debugger" })], pages), REQ),
    [],
  );
});

test("a name inside the work title or the repo name is rejected", () => {
  const titled = [
    { url: "https://example.com/replay-debugger", title: "Replay", text: "Ada Example wrote this sync tool." },
  ];
  assert.deepEqual(
    normalizeExa(body([person({ work_title: "Ada Example Sync Tool" })], titled), REQ),
    [],
  );
  const repo = [
    { url: "https://github.com/someone/ada-example", title: "someone/repo", text: "Ada Example wrote this sync tool." },
  ];
  assert.deepEqual(
    normalizeExa(body([person({ work_url: "https://github.com/someone/ada-example", profile_url: "" })], repo), REQ),
    [],
  );
});

test("a real two-word name in the page text is kept", () => {
  const pages = [
    { url: "https://example.com/replay-debugger", title: "Replay Debugger", text: "Grace Other wrote the replay debugger." },
  ];
  const out = normalizeExa(body([person({ name: "Grace Other", profile_url: "" })], pages), REQ);
  assert.equal(out.length, 1);
  assert.equal(out[0].name, "Grace Other");
});

test("a profile URL that only prefixes a longer linked URL is not exposed", () => {
  const pages = [
    {
      url: "https://example.com/replay-debugger",
      title: "Replay Debugger",
      text: "Ada Example wrote this. Code: https://github.com/adaex/replay",
    },
  ];
  const out = normalizeExa(body([person({ profile_url: "https://github.com/ada" })], pages), REQ);
  assert.equal(out.length, 1);
  assert.equal(out[0].socials.site, null);
  const linked = [{ ...pages[0], text: "Ada Example (https://github.com/ada) wrote this." }];
  const ok = normalizeExa(body([person({ profile_url: "https://github.com/ada" })], linked), REQ);
  assert.equal(ok[0].socials.site, "https://github.com/ada");
});

test("work URL not among retrieved pages is rejected", () => {
  const out = normalizeExa(
    body([person({ work_url: "https://example.com/guessed-url" })]),
    REQ,
  );
  assert.deepEqual(out, []);
});

test("work URL matches a returned page across www, scheme and trailing slash", () => {
  const out = normalizeExa(
    body([person({ work_url: "http://www.example.com/replay-debugger/" })]),
    REQ,
  );
  assert.equal(out.length, 1);
  assert.equal(out[0].sources[0].url, "https://example.com/replay-debugger");
});

test("duplicate work URLs and duplicate people are deduped", () => {
  const sameWork = normalizeExa(
    body([person(), person({ work_url: "https://www.example.com/replay-debugger/" })]),
    REQ,
  );
  assert.equal(sameWork.length, 1);
  const pages = [
    { url: "https://example.com/replay-debugger", title: "Replay", text: PAGE_TEXT },
    { url: "https://example.com/other-work", title: "Other", text: "Ada Example also wrote this sync note." },
  ];
  const samePerson = normalizeExa(
    body([person(), person({ work_url: "https://example.com/other-work", profile_url: "" })], pages),
    REQ,
  );
  assert.equal(samePerson.length, 1);
  assert.equal(samePerson[0].sources[0].url, "https://example.com/replay-debugger");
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
    const name = ["Ada", "Bea", "Cyd", "Dov", "Eli", "Fay", "Gus"][i] + " Example";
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
    ["Ada Example", "Bea Example", "Cyd Example", "Dov Example", "Eli Example"],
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

test("topics match whole words only: async is not sync, google is not go", () => {
  const text =
    "Replay Debugger by Ada Example: an async replay tool that ships google cloud logs over local_first storage.";
  const [c] = normalizeExa(
    body(
      [person({ excerpt: "", work_title: "Replay Debugger" })],
      [{ url: "https://example.com/replay-debugger", title: "Replay Debugger", author: null, text }],
    ),
    { ...REQ, interests: ["sync", "go", "Local-First", "cloud logs"] },
  );
  assert.deepEqual(c.topics, ["Local-First", "cloud logs"]);
});
