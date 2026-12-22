/**
 * Sign up for, and stop, iMessage alerts about new matches for one search.
 *
 * Demo scope: the number is not confirmed with a code first. The consent box, the per-number and daily caps,
 * STOP (msgbubbles enforces it on pooled lines) and the unsubscribe link in every text keep that contained.
 * TODO: confirm the number with a one-time code before alerts go to real users, so nobody can sign up a
 * number that isn't theirs.
 */
import { randomBytes, randomUUID } from "node:crypto";
import type { Role } from "@/lib/receipts/types";
import { CONSENT_TEXT } from "./consent";
import { SendError } from "./msgbubbles";
import type { Sender } from "./msgbubbles";
import { normalizePhone } from "./phone";
import type { AlertStore, Subscription } from "./store";

export type AlertsErrorCode =
  | "INVALID_REQUEST"
  | "INVALID_PHONE"
  | "TOO_MANY_ALERTS"
  | "TRY_LATER"
  | "CANNOT_TEXT"
  | "OPTED_OUT"
  | "SEND_FAILED"
  | "ALERTS_UNAVAILABLE"
  | "INTERNAL_ERROR";

export class AlertsError extends Error {
  readonly code: AlertsErrorCode;

  /**
   * @param code wire error code
   * @param message short safe message, never containing the phone number
   */
  constructor(code: AlertsErrorCode, message: string) {
    super(message);
    this.name = "AlertsError";
    this.code = code;
  }
}

/** Sign-ups one number can hold. */
export const MAX_PER_PHONE = 5;
/** New sign-ups per number per hour. */
export const MAX_PER_PHONE_PER_HOUR = 3;
/** New sign-ups across all numbers per day: a ceiling on texts while numbers aren't confirmed. */
export const MAX_PER_DAY = 200;

const HOUR_MS = 60 * 60 * 1000;

export interface SignupRequest {
  phone: string;
  role: Role;
  intent: string;
  interests: string[];
}

export interface SignupDeps {
  store: AlertStore;
  send: Sender;
  /** The pooled number texts come from. */
  fromHandle: string;
  /** Public site origin for the unsubscribe link. */
  origin: string;
  now?: () => Date;
}

/**
 * Validate an untrusted sign-up body. Limits match POST /api/match.
 * @param input parsed JSON body
 * @returns the sign-up with the phone in E.164 and the search trimmed
 * @throws AlertsError INVALID_REQUEST or INVALID_PHONE
 */
export function parseSignup(input: unknown): SignupRequest {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new AlertsError("INVALID_REQUEST", "Expected JSON object");
  const o = input as Record<string, unknown>;
  if (o.consent !== true) throw new AlertsError("INVALID_REQUEST", "Consent required");
  if (o.role !== "eng" && o.role !== "gtm") throw new AlertsError("INVALID_REQUEST", "Invalid role");
  const intent = o.intent ?? "";
  if (typeof intent !== "string" || intent.length > 500) throw new AlertsError("INVALID_REQUEST", "Invalid intent");
  const interests = o.interests ?? [];
  if (
    !Array.isArray(interests) ||
    interests.length > 6 ||
    interests.some((x) => typeof x !== "string" || x.length > 64)
  )
    throw new AlertsError("INVALID_REQUEST", "Invalid interests");
  const search = {
    intent: intent.trim(),
    interests: (interests as string[]).map((x) => x.trim()).filter(Boolean),
  };
  if (!search.intent && search.interests.length === 0)
    throw new AlertsError("INVALID_REQUEST", "Describe the search first");
  const phone = typeof o.phone === "string" ? normalizePhone(o.phone) : null;
  if (!phone) throw new AlertsError("INVALID_PHONE", "Invalid phone number");
  return { phone, role: o.role, ...search };
}

/**
 * A short, single-line name for the search, for texts.
 * @param s the search
 * @returns e.g. Engineering: "local-first sync engine"
 */
export function searchLabel(s: Pick<SignupRequest, "role" | "intent" | "interests">): string {
  const what = s.intent.replace(/\s+/g, " ") || s.interests.join(", ");
  const short = what.length > 80 ? `${what.slice(0, 79).trimEnd()}…` : what;
  return `${s.role === "eng" ? "Engineering" : "Go-to-market"}: "${short}"`;
}

/**
 * The link that stops one sign-up.
 * @param origin site origin
 * @param token the sign-up's unsubscribe token
 * @returns an https URL
 */
export function unsubscribeUrl(origin: string, token: string): string {
  return `${origin}/alerts/unsubscribe?token=${encodeURIComponent(token)}`;
}

/**
 * The first text: confirms the sign-up and says how to stop.
 * @param sub the new sign-up
 * @param origin site origin
 * @returns message text
 */
export function confirmationText(sub: Pick<Subscription, "role" | "intent" | "interests" | "unsubscribe_token">, origin: string): string {
  return [
    `founding engineer: you're set. We'll text you when new people match ${searchLabel(sub)}, at most once a day.`,
    `Reply STOP to opt out, or stop just this search: ${unsubscribeUrl(origin, sub.unsubscribe_token)}`,
  ].join("\n\n");
}

const SAME = (a: SignupRequest, b: Subscription) =>
  a.role === b.role && a.intent === b.intent && a.interests.join("\n") === b.interests.join("\n");

/**
 * Sign a number up for alerts on one search and text a confirmation. Signing up again for the same search
 * changes nothing and sends nothing.
 * @param req validated sign-up
 * @param deps store, sender and settings
 * @returns "subscribed", or "already_subscribed" when this number already follows this search
 * @throws AlertsError for limits and for texts msgbubbles won't accept; nothing is kept when the text fails
 */
export async function signUp(
  req: SignupRequest,
  deps: SignupDeps,
): Promise<{ status: "subscribed" | "already_subscribed" }> {
  const now = (deps.now ?? (() => new Date()))();
  const mine = await deps.store.listForPhone(req.phone);
  if (mine.some((s) => SAME(req, s))) return { status: "already_subscribed" };
  if (mine.length >= MAX_PER_PHONE) throw new AlertsError("TOO_MANY_ALERTS", "Too many alerts for this number");
  const lastHour = mine.filter((s) => Date.parse(s.created_at) > now.getTime() - HOUR_MS).length;
  if (lastHour >= MAX_PER_PHONE_PER_HOUR) throw new AlertsError("TRY_LATER", "Too many sign-ups for this number");
  if ((await deps.store.countSince(new Date(now.getTime() - 24 * HOUR_MS))) >= MAX_PER_DAY)
    throw new AlertsError("TRY_LATER", "Daily sign-up limit reached");

  const sub = await deps.store.insert({
    phone: req.phone,
    role: req.role,
    intent: req.intent,
    interests: req.interests,
    from_handle: deps.fromHandle,
    unsubscribe_token: randomBytes(24).toString("base64url"),
    consent_text: CONSENT_TEXT,
  });
  try {
    await deps.send({ to: sub.phone, text: confirmationText(sub, deps.origin), idempotencyKey: randomUUID() });
  } catch (e) {
    // No confirmation, no sign-up: don't keep a number we couldn't text.
    await deps.store.remove(sub.id).catch(() => undefined);
    if (!(e instanceof SendError)) throw e;
    const code: AlertsErrorCode = e.code === "RATE_LIMITED" ? "TRY_LATER" : e.code;
    throw new AlertsError(code, "Confirmation text not sent");
  }
  return { status: "subscribed" };
}

const TOKEN = /^[A-Za-z0-9_-]{32}$/;

/**
 * Stop one sign-up. Its row, phone number included, is deleted.
 * @param token the token from the unsubscribe link
 * @param store where sign-ups live
 * @returns "unsubscribed", or "not_found" when the link was already used or never existed
 * @throws AlertsError INVALID_REQUEST for a malformed token
 */
export async function unsubscribe(
  token: unknown,
  store: AlertStore,
): Promise<{ status: "unsubscribed" | "not_found" }> {
  if (typeof token !== "string" || !TOKEN.test(token)) throw new AlertsError("INVALID_REQUEST", "Invalid link");
  return { status: (await store.removeByToken(token)) ? "unsubscribed" : "not_found" };
}
