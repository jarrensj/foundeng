/**
 * Tests for iMessage alert sign-ups: phone parsing, settings, sign-up rules, and the Supabase and
 * msgbubbles requests. Everything is faked; no test touches the network. Numbers are from the
 * fictional 555-01xx range.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { alertsConfig, siteOrigin } from "./config";
import { msgbubblesSender, SendError } from "./msgbubbles";
import type { OutgoingMessage, Sender } from "./msgbubbles";
import { normalizePhone } from "./phone";
import { CONSENT_TEXT } from "./consent";
import {
  AlertsError,
  MAX_PER_DAY,
  MAX_PER_PHONE,
  confirmationText,
  parseSignup,
  searchLabel,
  signUp,
  unsubscribe,
} from "./signup";
import type { SignupRequest } from "./signup";
import { StoreError, supabaseStore } from "./store";
import type { AlertStore, NewSubscription, Subscription } from "./store";

const PHONE = "+15555550123";
const FROM = "+15555550100";
const NOW = new Date("2026-12-21T12:00:00Z");

/** An in-memory store with the same rules as the table. */
function memoryStore(seed: Subscription[] = [], dailyCount = 0) {
  const rows = [...seed];
  let n = 0;
  const store: AlertStore = {
    async listForPhone(phone) {
      return rows.filter((r) => r.phone === phone);
    },
    async countSince(since) {
      return dailyCount + rows.filter((r) => Date.parse(r.created_at) >= since.getTime()).length;
    },
    async insert(row: NewSubscription) {
      const created = { ...row, id: `sub-${++n}`, consented_at: NOW.toISOString(), created_at: NOW.toISOString() };
      rows.push(created);
      return created;
    },
    async remove(id) {
      const i = rows.findIndex((r) => r.id === id);
      if (i >= 0) rows.splice(i, 1);
    },
    async removeByToken(token) {
      const i = rows.findIndex((r) => r.unsubscribe_token === token);
      if (i < 0) return false;
      rows.splice(i, 1);
      return true;
    },
  };
  return { store, rows };
}

function sub(over: Partial<Subscription> = {}): Subscription {
  return {
    id: "old",
    phone: PHONE,
    role: "eng",
    intent: "other search",
    interests: [],
    from_handle: FROM,
    unsubscribe_token: "t".repeat(32),
    consent_text: CONSENT_TEXT,
    consented_at: "2026-12-01T00:00:00Z",
    created_at: "2026-12-01T00:00:00Z",
    ...over,
  };
}

function recorder(fail?: SendError) {
  const sent: OutgoingMessage[] = [];
  const send: Sender = async (m) => {
    sent.push(m);
    if (fail) throw fail;
    return { id: "msg-1" };
  };
  return { send, sent };
}

const REQ: SignupRequest = { phone: PHONE, role: "eng", intent: "local-first sync engine", interests: ["sync"] };
const deps = (store: AlertStore, send: Sender) => ({
  store,
  send,
  fromHandle: FROM,
  origin: "https://example.test",
  now: () => NOW,
});

test("normalizePhone: E.164 from US formats and +country codes", () => {
  const ok: [string, string][] = [
    ["(555) 555-0123", PHONE],
    ["555.555.0123", PHONE],
    ["1 555 555 0123", PHONE],
    ["+1 555 555 0123", PHONE],
    ["+44 20 7946 0958", "+442079460958"],
  ];
  for (const [raw, want] of ok) assert.equal(normalizePhone(raw), want, raw);
  for (const raw of ["", "555-0123", "055 555 0123", "+0 555", "555-555-0123 ext 4", "12+3456789012", "a".repeat(40)])
    assert.equal(normalizePhone(raw), null, raw);
});

test("alertsConfig: off unless every value is set and well-formed", () => {
  const env = {
    SUPABASE_URL: "https://demo.supabase.co/",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_x",
    MSGBUBBLES_API_KEY: "sk_test_x",
    MSGBUBBLES_PHONE_NUMBER: "(555) 555-0100",
  };
  assert.deepEqual(alertsConfig(env), {
    supabaseUrl: "https://demo.supabase.co",
    supabaseKey: "sb_secret_x",
    msgbubblesKey: "sk_test_x",
    fromHandle: FROM,
  });
  for (const k of Object.keys(env)) assert.equal(alertsConfig({ ...env, [k]: "" }), null, k);
  assert.equal(alertsConfig({ ...env, SUPABASE_URL: "http://demo.supabase.co" }), null);
  assert.equal(alertsConfig({ ...env, MSGBUBBLES_PHONE_NUMBER: "not a number" }), null);
});

test("siteOrigin prefers the production domain on Vercel", () => {
  assert.equal(siteOrigin("http://localhost:3000/api/alerts", {}), "http://localhost:3000");
  assert.equal(
    siteOrigin("https://preview.vercel.app/api/alerts", { VERCEL_PROJECT_PRODUCTION_URL: "antiresume.vercel.app" }),
    "https://antiresume.vercel.app",
  );
});

test("parseSignup: consent, a search and a textable number are required", () => {
  const body = { phone: "(555) 555-0123", role: "eng", intent: " sync ", interests: [" crdt ", ""], consent: true };
  assert.deepEqual(parseSignup(body), { phone: PHONE, role: "eng", intent: "sync", interests: ["crdt"] });
  const code = (b: unknown) => {
    try {
      parseSignup(b);
      return "ok";
    } catch (e) {
      assert.ok(e instanceof AlertsError);
      return e.code;
    }
  };
  assert.equal(code({ ...body, consent: false }), "INVALID_REQUEST");
  assert.equal(code({ ...body, consent: "yes" }), "INVALID_REQUEST");
  assert.equal(code({ ...body, intent: "", interests: [] }), "INVALID_REQUEST");
  assert.equal(code({ ...body, role: "pm" }), "INVALID_REQUEST");
  assert.equal(code({ ...body, interests: Array(7).fill("x") }), "INVALID_REQUEST");
  assert.equal(code({ ...body, intent: "x".repeat(501) }), "INVALID_REQUEST");
  assert.equal(code({ ...body, phone: "555-0123" }), "INVALID_PHONE");
  assert.equal(code(null), "INVALID_REQUEST");
});

test("signUp stores the sign-up and texts a confirmation with STOP and an unsubscribe link", async () => {
  const { store, rows } = memoryStore();
  const { send, sent } = recorder();
  assert.deepEqual(await signUp(REQ, deps(store, send)), { status: "subscribed" });
  assert.equal(rows.length, 1);
  const row = rows[0];
  assert.equal(row.phone, PHONE);
  assert.equal(row.from_handle, FROM);
  assert.equal(row.consent_text, CONSENT_TEXT);
  assert.match(row.unsubscribe_token, /^[A-Za-z0-9_-]{32}$/);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, PHONE);
  assert.match(sent[0].text, /Engineering: "local-first sync engine"/);
  assert.match(sent[0].text, /Reply STOP/);
  assert.ok(sent[0].text.includes(`https://example.test/alerts/unsubscribe?token=${row.unsubscribe_token}`));
  assert.ok(sent[0].idempotencyKey);
});

test("signUp for a search the number already follows changes nothing and sends nothing", async () => {
  const { store, rows } = memoryStore([sub({ intent: REQ.intent, interests: REQ.interests })]);
  const { send, sent } = recorder();
  assert.deepEqual(await signUp(REQ, deps(store, send)), { status: "already_subscribed" });
  assert.equal(rows.length, 1);
  assert.equal(sent.length, 0);
});

test("signUp limits: per number, per number per hour, and per day", async () => {
  const fail = async (store: AlertStore) => {
    const { send, sent } = recorder();
    try {
      await signUp(REQ, deps(store, send));
      return "ok";
    } catch (e) {
      assert.ok(e instanceof AlertsError);
      assert.equal(sent.length, 0);
      return e.code;
    }
  };
  const many = Array.from({ length: MAX_PER_PHONE }, (_, i) => sub({ id: `s${i}`, intent: `search ${i}` }));
  assert.equal(await fail(memoryStore(many).store), "TOO_MANY_ALERTS");
  const recent = Array.from({ length: 3 }, (_, i) =>
    sub({ id: `r${i}`, intent: `recent ${i}`, created_at: new Date(NOW.getTime() - 10 * 60_000).toISOString() }),
  );
  assert.equal(await fail(memoryStore(recent).store), "TRY_LATER");
  assert.equal(await fail(memoryStore([], MAX_PER_DAY).store), "TRY_LATER");
});

test("signUp keeps nothing when the confirmation text fails, and says why", async () => {
  const cases: [SendError, string][] = [
    [new SendError("OPTED_OUT"), "OPTED_OUT"],
    [new SendError("CANNOT_TEXT"), "CANNOT_TEXT"],
    [new SendError("INVALID_PHONE"), "INVALID_PHONE"],
    [new SendError("RATE_LIMITED"), "TRY_LATER"],
    [new SendError("SEND_FAILED"), "SEND_FAILED"],
  ];
  for (const [err, want] of cases) {
    const { store, rows } = memoryStore();
    await assert.rejects(signUp(REQ, deps(store, recorder(err).send)), (e) => e instanceof AlertsError && e.code === want);
    assert.equal(rows.length, 0, want);
  }
});

test("unsubscribe deletes the sign-up once, and rejects malformed links", async () => {
  const token = "a".repeat(32);
  const { store, rows } = memoryStore([sub({ unsubscribe_token: token })]);
  assert.deepEqual(await unsubscribe(token, store), { status: "unsubscribed" });
  assert.equal(rows.length, 0);
  assert.deepEqual(await unsubscribe(token, store), { status: "not_found" });
  for (const bad of [undefined, "", "short", "a".repeat(33), "a".repeat(31) + "!"])
    await assert.rejects(unsubscribe(bad, store), (e) => e instanceof AlertsError && e.code === "INVALID_REQUEST");
});

test("searchLabel and confirmationText stay short and single-line per part", () => {
  assert.equal(searchLabel({ role: "gtm", intent: "", interests: ["devtools", "sales"] }), 'Go-to-market: "devtools, sales"');
  const long = searchLabel({ role: "eng", intent: `a\n${"b".repeat(200)}`, interests: [] });
  assert.ok(long.length < 100 && !long.includes("\n") && long.includes("…"));
  assert.ok(!confirmationText(sub(), "https://x.test").includes(PHONE));
  assert.match(confirmationText(sub(), "https://x.test"), /^antiResume: /);
});

type Call = { url: string; init: RequestInit };

/**
 * A fetch that records calls and answers from a queue.
 * @param answers responses to return in order
 */
function fakeFetch(...answers: Response[]) {
  const calls: Call[] = [];
  const fetchImpl = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const a = answers.shift();
    if (!a) throw new Error("unexpected call");
    return a;
  }) as typeof fetch;
  return { fetchImpl, calls };
}

test("supabaseStore: REST paths, headers and parsing", async () => {
  const cfg = { supabaseUrl: "https://demo.supabase.co", supabaseKey: "sb_secret_x" };
  const f = fakeFetch(
    Response.json([sub()]),
    new Response("[]", { headers: { "content-range": "0-0/42" } }),
    Response.json([sub({ id: "new" })], { status: 201 }),
    new Response(null, { status: 204 }),
    Response.json([{ id: "old" }]),
    Response.json([]),
  );
  const store = supabaseStore(cfg, f.fetchImpl);
  assert.equal((await store.listForPhone(PHONE)).length, 1);
  assert.equal(await store.countSince(NOW), 42);
  assert.equal((await store.insert(sub())).id, "new");
  await store.remove("old");
  assert.equal(await store.removeByToken("a".repeat(32)), true);
  assert.equal(await store.removeByToken("b".repeat(32)), false);

  const [list, count, insert, remove, unsub] = f.calls;
  const u = (c: Call) => new URL(c.url);
  assert.equal(u(list).pathname, "/rest/v1/alert_subscriptions");
  assert.equal(u(list).searchParams.get("phone"), `eq.${PHONE}`);
  assert.equal(u(count).searchParams.get("created_at"), `gte.${NOW.toISOString()}`);
  assert.equal((count.init.headers as Record<string, string>).prefer, "count=exact");
  assert.equal(insert.init.method, "POST");
  assert.equal(JSON.parse(String(insert.init.body)).phone, PHONE);
  assert.equal(remove.init.method, "DELETE");
  assert.equal(u(remove).searchParams.get("id"), "eq.old");
  assert.equal(u(unsub).searchParams.get("unsubscribe_token"), `eq.${"a".repeat(32)}`);
  const h = list.init.headers as Record<string, string>;
  assert.equal(h.apikey, "sb_secret_x");
  assert.equal(h.authorization, undefined, "new secret keys go in apikey only");
});

test("supabaseStore: legacy JWT keys also go in Authorization; failures carry the status only", async () => {
  const f = fakeFetch(Response.json([]), new Response("boom", { status: 500 }));
  const store = supabaseStore({ supabaseUrl: "https://demo.supabase.co", supabaseKey: "eyJhbGciOi.x.y" }, f.fetchImpl);
  await store.listForPhone(PHONE);
  assert.equal((f.calls[0].init.headers as Record<string, string>).authorization, "Bearer eyJhbGciOi.x.y");
  await assert.rejects(store.listForPhone(PHONE), (e) => {
    assert.ok(e instanceof StoreError);
    assert.equal(e.status, 500);
    assert.ok(!e.message.includes("555"));
    return true;
  });
});

test("msgbubblesSender: sends from the pooled number and maps msgbubbles errors", async () => {
  const cfg = { msgbubblesKey: "sk_test_x", fromHandle: FROM };
  const ok = fakeFetch(Response.json({ data: { id: "m1", status: "queued" }, request_id: "req_1" }, { status: 202 }));
  assert.deepEqual(await msgbubblesSender(cfg, ok.fetchImpl)({ to: PHONE, text: "hi", idempotencyKey: "k1" }), { id: "m1" });
  const call = ok.calls[0];
  assert.equal(call.url, "https://api.msgbubbles.com/v1/messages");
  const h = call.init.headers as Record<string, string>;
  assert.equal(h.authorization, "Bearer sk_test_x");
  assert.equal(h["idempotency-key"], "k1");
  assert.deepEqual(JSON.parse(String(call.init.body)), { to: PHONE, from_handle: FROM, text: "hi" });

  const errors: [number, string, string][] = [
    [409, "recipient_opted_out", "OPTED_OUT"],
    [409, "pooled_recipient_conflict", "CANNOT_TEXT"],
    [400, "invalid_handle", "INVALID_PHONE"],
    [429, "rate_limited", "RATE_LIMITED"],
    [429, "monthly_quota_exceeded", "RATE_LIMITED"],
    [503, "device_offline", "SEND_FAILED"],
    [401, "unauthorized", "SEND_FAILED"],
  ];
  const quiet = console.error;
  console.error = () => {};
  try {
    for (const [status, error, want] of errors) {
      const f = fakeFetch(Response.json({ error, message: "x", request_id: "req_2" }, { status }));
      await assert.rejects(
        msgbubblesSender(cfg, f.fetchImpl)({ to: PHONE, text: "hi", idempotencyKey: "k" }),
        (e) => e instanceof SendError && e.code === want,
        error,
      );
    }
    const down = (async () => {
      throw new Error("network");
    }) as typeof fetch;
    await assert.rejects(
      msgbubblesSender(cfg, down)({ to: PHONE, text: "hi", idempotencyKey: "k" }),
      (e) => e instanceof SendError && e.code === "SEND_FAILED",
    );
  } finally {
    console.error = quiet;
  }
});
