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
 * @returns status and parsed JSON
 */
async function call(body: string): Promise<{ status: number; json: MatchResponse & ErrorResponse }> {
  const res = await POST(
    new Request("http://localhost/api/match", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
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

test("503 for live mode", async () => {
  const { status, json } = await call(JSON.stringify({ role: "eng", weights: BALANCED, mode: "live" }));
  assert.equal(status, 503);
  assert.equal(json.error.code, "LIVE_UNAVAILABLE");
});
