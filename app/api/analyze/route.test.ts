/**
 * Tests for the POST /api/analyze HTTP adapter. Fetch is always stubbed and no
 * provider call happens.
 * Author: qdrtech
 * Date: 2026-12-21
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { POST } from "./route";
import { liveCallsSpent } from "@/lib/receipts/match";
import type { AnalyzeResponse, ErrorResponse } from "@/lib/receipts/types";

const BALANCED = { resilience: 25, launches: 25, online: 25, ownership: 25 };
const ON = {
  RECEIPTS_LIVE: "1",
  EXA_API_KEY: "test-key",
  RECEIPTS_LIVE_TOKEN: undefined,
  RECEIPTS_LIVE_MAX: "1000",
};
const URL_TEXT =
  "Slipstream is a local-first sync engine. Written by Hiten Example. Slipstream merges offline edits with CRDTs.";
const WORK_URL = "https://hiten.example.dev/work/slipstream/";

/**
 * Build a stub Exa /search body with one verified person.
 * @returns the body
 */
function exaBody(): Record<string, unknown> {
  return {
    results: [{ url: WORK_URL, title: "Slipstream", author: "Hiten Example", text: URL_TEXT }],
    output: {
      content: {
        people: [
          {
            name: "Hiten Example",
            profile_url: "",
            work_url: WORK_URL,
            work_title: "Slipstream",
            excerpt: "Slipstream is a local-first sync engine.",
            claim: "Built a local-first sync engine.",
            work_kind: "project",
            attribution: "Written by Hiten Example.",
          },
        ],
      },
    },
  };
}

/**
 * Run a body with stubbed env and fetch, then restore both.
 * @param env env values to set; undefined deletes the key
 * @param stub replacement for globalThis.fetch
 * @param fn test body
 */
async function withEnv(
  env: Record<string, string | undefined>,
  stub: () => Promise<Response>,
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
 * Call POST with a JSON body built from overrides of a valid request.
 * @param over body field overrides
 * @returns status and parsed JSON
 */
async function call(
  over: Record<string, unknown> = {},
): Promise<{ status: number; json: AnalyzeResponse & ErrorResponse }> {
  const res = await POST(
    new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        profile: WORK_URL,
        role: "eng",
        intent: "local-first sync engine, CRDTs, offline-first developer tools",
        interests: ["local-first", "payments"],
        weights: BALANCED,
        ...over,
      }),
    }),
  );
  return { status: res.status, json: await res.json() };
}

let fetches = 0;

/**
 * A fetch stub that counts calls and answers with the stub Exa body.
 * @returns the stub response
 */
async function okFetch(): Promise<Response> {
  fetches++;
  return new Response(JSON.stringify(exaBody()));
}

test("200 ok with a verified person, drawer fields and fit", async () => {
  await withEnv(ON, okFetch, async () => {
    const before = liveCallsSpent();
    const { status, json } = await call();
    assert.equal(status, 200);
    assert.equal(liveCallsSpent(), before + 1);
    assert.equal(json.meta.status, "ok");
    const c = json.candidate;
    assert.ok(c);
    assert.equal(c.name, "Hiten Example");
    assert.equal(c.score, null);
    assert.ok(c.headline && c.tldr && c.dm && c.evidence && c.timeline && c.vouches);
    const src = `${c.id}:src:work`;
    assert.deepEqual(json.fit, {
      matched: [
        { topic: "local-first", evidenceIds: [src] },
        { topic: "sync", evidenceIds: [src] },
      ],
      missing: ["payments"],
    });
  });
});

test("x.com and twitter.com links give 200 unsupported_source with no fetch and no cap spent", async () => {
  fetches = 0;
  await withEnv(ON, okFetch, async () => {
    const before = liveCallsSpent();
    for (const profile of [
      "https://x.com/hiten",
      "https://twitter.com/hiten",
      "mobile.twitter.com/hiten",
      "x.com./hiten",
      "TWITTER.COM./hiten",
      "www.x.com/hiten",
    ]) {
      const { status, json } = await call({ profile });
      assert.equal(status, 200);
      assert.equal(json.candidate, null);
      assert.equal(json.meta.status, "unsupported_source");
      assert.deepEqual(json.fit.matched, []);
      assert.deepEqual(json.fit.missing, ["local-first", "payments", "sync"]);
    }
    assert.equal(liveCallsSpent(), before);
  });
  assert.equal(fetches, 0);
});

test("400 for a missing or overlong profile and for malformed JSON", async () => {
  for (const profile of [undefined, "x".repeat(301)]) {
    const { status, json } = await call({ profile });
    assert.equal(status, 400);
    assert.deepEqual(json, {
      error: { code: "INVALID_REQUEST", message: "Invalid analyze request" },
    });
  }
  const res = await POST(new Request("http://localhost/api/analyze", { method: "POST", body: "{nope" }));
  assert.equal(res.status, 400);
});

test("503 when the flag is off, with no fetch", async () => {
  fetches = 0;
  await withEnv({ ...ON, RECEIPTS_LIVE: undefined }, okFetch, async () => {
    const { status, json } = await call();
    assert.equal(status, 503);
    assert.equal(json.error.code, "LIVE_UNAVAILABLE");
  });
  assert.equal(fetches, 0);
});

test("200 not_found for a name with no matching person", async () => {
  await withEnv(ON, okFetch, async () => {
    const { status, json } = await call({ profile: "Someone Else" });
    assert.equal(status, 200);
    assert.equal(json.candidate, null);
    assert.equal(json.meta.status, "not_found");
    assert.ok(json.meta.message);
  });
});

test("504 on timeout and 502 on provider failure, with no provider text", async () => {
  await withEnv(
    ON,
    async () => {
      throw new DOMException("timed out", "TimeoutError");
    },
    async () => {
      const { status, json } = await call();
      assert.equal(status, 504);
      assert.deepEqual(json, { error: { code: "LIVE_TIMEOUT", message: "Live retrieval timed out" } });
    },
  );
  await withEnv(ON, async () => new Response("provider secret", { status: 500 }), async () => {
    const { status, json } = await call();
    assert.equal(status, 502);
    assert.deepEqual(json, { error: { code: "LIVE_FAILED", message: "Live retrieval failed" } });
  });
});

test("500 INTERNAL_ERROR for an unknown error", async () => {
  const body = {
    get role(): string {
      throw new Error("unexpected");
    },
  };
  const request = { json: async () => body } as unknown as Request;
  const res = await POST(request);
  assert.equal(res.status, 500);
  assert.deepEqual(await res.json(), {
    error: { code: "INTERNAL_ERROR", message: "Analyze service failed" },
  });
});
