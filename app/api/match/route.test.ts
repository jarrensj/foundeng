/**
 * Tests for the POST /api/match HTTP adapter. Owned by A1.
 * Author: qdrtech
 * Date: 2026-12-21
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { POST } from "./route";
import type { ErrorResponse, MatchResponse } from "@/lib/receipts/types";

const BALANCED = { resilience: 25, launches: 25, online: 25, ownership: 25 };

/**
 * Call POST with a raw body.
 * @param body request body text
 * @param headers extra request headers
 * @returns status and parsed JSON
 */
async function call(
  body: string,
  headers: Record<string, string> = {},
): Promise<{ status: number; json: MatchResponse & ErrorResponse }> {
  const res = await POST(
    new Request("http://localhost/api/match", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body,
    }),
  );
  return { status: res.status, json: await res.json() };
}

test("200 with ranked eng candidates", async () => {
  const { status, json } = await call(
    JSON.stringify({ founderHandle: "@jarrensj", role: "eng", intent: "local-first", weights: BALANCED }),
  );
  assert.equal(status, 200);
  assert.deepEqual(json.candidates.map((c) => c.id), ["kai", "mara", "ines"]);
});

test("400 for invalid role and weights", async () => {
  const { status, json } = await call(JSON.stringify({ role: "bad", weights: {} }));
  assert.equal(status, 400);
  assert.deepEqual(json, { error: { code: "INVALID_REQUEST", message: "Invalid match request" } });
});

test("400 for malformed JSON", async () => {
  const { status, json } = await call("{not json");
  assert.equal(status, 400);
  assert.equal(json.error.code, "INVALID_REQUEST");
});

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

const LIVE_BODY = JSON.stringify({ role: "eng", weights: BALANCED, mode: "live" });

test("503 for live mode when live is not enabled, with no fetch", async () => {
  let calls = 0;
  const stub = async () => {
    calls++;
    return new Response("{}", { status: 500 });
  };
  await withEnv(
    { RECEIPTS_LIVE: undefined, EXA_API_KEY: undefined, RECEIPTS_LIVE_TOKEN: undefined },
    stub,
    async () => {
      const { status, json } = await call(LIVE_BODY);
      assert.equal(status, 503);
      assert.equal(json.error.code, "LIVE_UNAVAILABLE");
    },
  );
  assert.equal(calls, 0);
});

test("x-receipts-live-token header gates the live call", async () => {
  let calls = 0;
  const stub = async () => {
    calls++;
    return new Response("provider down", { status: 500 });
  };
  await withEnv(
    {
      RECEIPTS_LIVE: "1",
      EXA_API_KEY: "test-key",
      RECEIPTS_LIVE_TOKEN: "s3cret-token",
      RECEIPTS_LIVE_MAX: "1000",
    },
    stub,
    async () => {
      const wrong = await call(LIVE_BODY, { "x-receipts-live-token": "nope" });
      assert.equal(wrong.status, 503);
      assert.equal(calls, 0);
      const right = await call(LIVE_BODY, { "x-receipts-live-token": "s3cret-token" });
      assert.equal(right.status, 502);
      assert.equal(right.json.error.code, "LIVE_FAILED");
      assert.equal(calls, 1);
    },
  );
});
