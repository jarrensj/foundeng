/**
 * Send one iMessage (SMS fallback is msgbubbles' call) from the pooled number.
 * API: https://docs.msgbubbles.com/messages. Server only: the key is a secret.
 * Logs carry msgbubbles' error code and request id only, never the recipient.
 */
import type { AlertsConfig } from "./config";

const API = "https://api.msgbubbles.com/v1/messages";
const TIMEOUT_MS = 8000;

export type SendFailure = "INVALID_PHONE" | "CANNOT_TEXT" | "OPTED_OUT" | "RATE_LIMITED" | "SEND_FAILED";

export class SendError extends Error {
  readonly code: SendFailure;

  /** @param code why the message wasn't accepted */
  constructor(code: SendFailure) {
    super(`Message not sent (${code})`);
    this.name = "SendError";
    this.code = code;
  }
}

export interface OutgoingMessage {
  to: string;
  text: string;
  /** Same key for a retry of the same message, so msgbubbles never sends it twice. */
  idempotencyKey: string;
}

export type Sender = (msg: OutgoingMessage) => Promise<{ id: string }>;

/** msgbubbles error codes we can explain to the person, by what they mean for them. */
const FAILURES: Record<string, SendFailure> = {
  invalid_handle: "INVALID_PHONE",
  // A pooled line is reserved per recipient; another org already holds this one for them.
  pooled_recipient_conflict: "CANNOT_TEXT",
  recipient_opted_out: "OPTED_OUT",
  rate_limited: "RATE_LIMITED",
  monthly_quota_exceeded: "RATE_LIMITED",
};

/**
 * Build a sender bound to the pooled number.
 * @param config alert settings with the msgbubbles key and pooled number
 * @param fetchImpl fetch to use, for tests
 * @returns a function that sends one message and resolves once msgbubbles accepts it
 */
export function msgbubblesSender(
  config: Pick<AlertsConfig, "msgbubblesKey" | "fromHandle">,
  fetchImpl: typeof fetch = fetch,
): Sender {
  return async ({ to, text, idempotencyKey }) => {
    let res: Response;
    try {
      res = await fetchImpl(API, {
        method: "POST",
        headers: {
          authorization: `Bearer ${config.msgbubblesKey}`,
          "content-type": "application/json",
          "idempotency-key": idempotencyKey,
        },
        body: JSON.stringify({ to, from_handle: config.fromHandle, text }),
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new SendError("SEND_FAILED");
    }
    const body = (await res.json().catch(() => null)) as {
      data?: { id?: unknown };
      error?: unknown;
      request_id?: unknown;
    } | null;
    if (res.ok && typeof body?.data?.id === "string") return { id: body.data.id };
    const code = typeof body?.error === "string" ? body.error : `http_${res.status}`;
    const failure = FAILURES[code];
    if (!failure) console.error("msgbubbles send failed", code, body?.request_id ?? "");
    throw new SendError(failure ?? "SEND_FAILED");
  };
}
