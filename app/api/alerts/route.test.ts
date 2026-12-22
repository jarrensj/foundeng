/**
 * Tests for the alert routes. Supabase and msgbubbles are stubbed through fetch; no test touches the network.
 */
import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { POST as signUpRoute } from "./route";
import { POST as unsubscribeRoute } from "./unsubscribe/route";

const ENV = {
  SUPABASE_URL: "https://demo.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  MSGBUBBLES_API_KEY: "sk_test_x",
  MSGBUBBLES_PHONE_NUMBER: "+15555550100",
};
const saved: Record<string, string | undefined> = {};
const realFetch = globalThis.fetch;

beforeEach(() => {
  for (const k of [...Object.keys(ENV), "VERCEL_PROJECT_PRODUCTION_URL"]) saved[k] = process.env[k];
  Object.assign(process.env, ENV);
  delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
});
afterEach(() => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  globalThis.fetch = realFetch;
});

const post = (handler: (r: Request) => Promise<Response>, path: string, body: string) =>
  handler(new Request(`http://localhost${path}`, { method: "POST", headers: { "content-type": "application/json" }, body }));

const SIGNUP = JSON.stringify({ phone: "555 555 0123", role: "eng", intent: "sync engine", interests: [], consent: true });

test("503 when alerts aren't configured, without touching Supabase or msgbubbles", async () => {
  delete process.env.MSGBUBBLES_API_KEY;
  let called = false;
  globalThis.fetch = (async () => {
    called = true;
    return new Response("{}");
  }) as typeof fetch;
  const res = await post(signUpRoute, "/api/alerts", SIGNUP);
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error.code, "ALERTS_UNAVAILABLE");
  assert.equal((await post(unsubscribeRoute, "/api/alerts/unsubscribe", '{"token":"x"}')).status, 503);
  assert.equal(called, false);
});

test("400 for bad JSON, missing consent or a bad number", async () => {
  globalThis.fetch = (async () => {
    throw new Error("should not be called");
  }) as typeof fetch;
  assert.equal((await post(signUpRoute, "/api/alerts", "nope")).status, 400);
  const noConsent = JSON.stringify({ ...JSON.parse(SIGNUP), consent: false });
  assert.equal((await post(signUpRoute, "/api/alerts", noConsent)).status, 400);
  const badPhone = JSON.stringify({ ...JSON.parse(SIGNUP), phone: "12" });
  const res = await post(signUpRoute, "/api/alerts", badPhone);
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error.code, "INVALID_PHONE");
});

test("200 subscribed: stores the sign-up, then texts from the pooled number", async () => {
  const calls: string[] = [];
  let texted: { to?: string; from_handle?: string; text?: string } = {};
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const u = new URL(String(url));
    calls.push(`${init?.method ?? "GET"} ${u.host}${u.pathname}`);
    if (u.host === "api.msgbubbles.com") {
      texted = JSON.parse(String(init?.body));
      return Response.json({ data: { id: "m1" }, request_id: "r" }, { status: 202 });
    }
    if (init?.method === "POST") {
      const row = JSON.parse(String(init.body));
      return Response.json([{ ...row, id: "s1", created_at: new Date().toISOString() }], { status: 201 });
    }
    if (u.searchParams.has("created_at")) return new Response("[]", { headers: { "content-range": "*/0" } });
    return Response.json([]);
  }) as typeof fetch;
  const res = await post(signUpRoute, "/api/alerts", SIGNUP);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: "subscribed" });
  assert.deepEqual(calls, [
    "GET demo.supabase.co/rest/v1/alert_subscriptions",
    "GET demo.supabase.co/rest/v1/alert_subscriptions",
    "POST demo.supabase.co/rest/v1/alert_subscriptions",
    "POST api.msgbubbles.com/v1/messages",
  ]);
  assert.equal(texted.to, "+15555550123");
  assert.equal(texted.from_handle, "+15555550100");
  assert.match(texted.text ?? "", /http:\/\/localhost\/alerts\/unsubscribe\?token=/);
});

test("unsubscribe: 200 with unsubscribed or not_found, 400 for a malformed token", async () => {
  let found = true;
  globalThis.fetch = (async () => Response.json(found ? [{ id: "s1" }] : [])) as typeof fetch;
  const token = JSON.stringify({ token: "a".repeat(32) });
  assert.deepEqual(await (await post(unsubscribeRoute, "/api/alerts/unsubscribe", token)).json(), { status: "unsubscribed" });
  found = false;
  assert.deepEqual(await (await post(unsubscribeRoute, "/api/alerts/unsubscribe", token)).json(), { status: "not_found" });
  assert.equal((await post(unsubscribeRoute, "/api/alerts/unsubscribe", '{"token":"short"}')).status, 400);
});
