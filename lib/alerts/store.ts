/**
 * Alert sign-ups in Supabase, through its REST API (PostgREST) with the service role key.
 * Errors never include the request URL or body, since both can hold a phone number.
 */
import type { Role } from "@/lib/receipts/types";
import type { AlertsConfig } from "./config";

export interface Subscription {
  id: string;
  phone: string;
  role: Role;
  intent: string;
  interests: string[];
  from_handle: string;
  unsubscribe_token: string;
  consent_text: string;
  consented_at: string;
  created_at: string;
}

export type NewSubscription = Omit<Subscription, "id" | "consented_at" | "created_at">;

export interface AlertStore {
  /** Every sign-up for one number, oldest first. A number has at most a handful. */
  listForPhone(phone: string): Promise<Subscription[]>;
  /** How many sign-ups were created since a time, across all numbers. */
  countSince(since: Date): Promise<number>;
  insert(row: NewSubscription): Promise<Subscription>;
  remove(id: string): Promise<void>;
  /** Delete the sign-up with this unsubscribe token. Returns false when there was none. */
  removeByToken(token: string): Promise<boolean>;
}

/** A Supabase request failed. Carries the HTTP status only. */
export class StoreError extends Error {
  readonly status: number;

  /** @param status HTTP status, or 0 when the request never got an answer */
  constructor(status: number) {
    super(`Supabase request failed (${status || "network"})`);
    this.name = "StoreError";
    this.status = status;
  }
}

const TABLE = "alert_subscriptions";
const TIMEOUT_MS = 8000;

/**
 * Build the Supabase-backed store.
 * @param config alert settings with the Supabase URL and key
 * @param fetchImpl fetch to use, for tests
 * @returns the store
 */
export function supabaseStore(
  config: Pick<AlertsConfig, "supabaseUrl" | "supabaseKey">,
  fetchImpl: typeof fetch = fetch,
): AlertStore {
  const headers: Record<string, string> = { apikey: config.supabaseKey, "content-type": "application/json" };
  // Legacy service_role keys are JWTs and also go in Authorization. New sb_secret_ keys go in apikey only.
  if (config.supabaseKey.startsWith("eyJ")) headers.authorization = `Bearer ${config.supabaseKey}`;

  async function call(query: URLSearchParams, init: { method?: string; prefer?: string; body?: unknown } = {}) {
    let res: Response;
    try {
      res = await fetchImpl(`${config.supabaseUrl}/rest/v1/${TABLE}?${query}`, {
        method: init.method ?? "GET",
        headers: init.prefer ? { ...headers, prefer: init.prefer } : headers,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new StoreError(0);
    }
    if (!res.ok) throw new StoreError(res.status);
    return res;
  }

  return {
    async listForPhone(phone) {
      const res = await call(new URLSearchParams({ select: "*", phone: `eq.${phone}`, order: "created_at.asc" }));
      return (await res.json()) as Subscription[];
    },
    async countSince(since) {
      const res = await call(
        new URLSearchParams({ select: "id", created_at: `gte.${since.toISOString()}`, limit: "1" }),
        { prefer: "count=exact" },
      );
      // Content-Range looks like "0-0/42", or "*/0" when nothing matched.
      const total = Number(res.headers.get("content-range")?.split("/")[1]);
      if (!Number.isInteger(total)) throw new StoreError(res.status);
      return total;
    },
    async insert(row) {
      const res = await call(new URLSearchParams({ select: "*" }), {
        method: "POST",
        prefer: "return=representation",
        body: row,
      });
      const [created] = (await res.json()) as Subscription[];
      if (!created) throw new StoreError(res.status);
      return created;
    },
    async remove(id) {
      await call(new URLSearchParams({ id: `eq.${id}` }), { method: "DELETE" });
    },
    async removeByToken(token) {
      const res = await call(new URLSearchParams({ unsubscribe_token: `eq.${token}`, select: "id" }), {
        method: "DELETE",
        prefer: "return=representation",
      });
      return ((await res.json()) as unknown[]).length > 0;
    },
  };
}
