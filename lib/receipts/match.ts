/**
 * Server-side composition for POST /api/match: request validation, source
 * selection, projection and ranking. Owned by A1.
 * Author: qdrtech
 * Date: 2026-12-21
 */
import { SIGNAL_KEYS } from "./types";
import type {
  Candidate,
  ErrorResponse,
  MatchRequest,
  MatchResponse,
  Mode,
  Prepared,
  Role,
  Weights,
} from "./types";
import { PREVIEW } from "./preview";
import { overlap, rank, selectPrepared } from "./rank";

export type MatchErrorCode = ErrorResponse["error"]["code"];

/**
 * An expected match failure with a wire error code.
 */
export class MatchError extends Error {
  readonly code: MatchErrorCode;

  /**
   * @param code wire error code
   * @param message short safe message
   */
  constructor(code: MatchErrorCode, message: string) {
    super(message);
    this.name = "MatchError";
    this.code = code;
  }
}

/**
 * Throw a MatchError.
 * @param code wire error code
 * @param message short safe message
 * @returns never
 */
function fail(code: MatchErrorCode, message: string): never {
  throw new MatchError(code, message);
}

/**
 * Validate an untrusted JSON body and apply defaults.
 * @param input parsed JSON body
 * @returns a normalized MatchRequest
 * @throws MatchError with code INVALID_REQUEST
 */
export function parseRequest(input: unknown): MatchRequest {
  if (!input || typeof input !== "object" || Array.isArray(input))
    fail("INVALID_REQUEST", "Expected JSON object");
  const o = input as Record<string, unknown>;
  const role = o.role;
  if (role !== "eng" && role !== "gtm") fail("INVALID_REQUEST", "Invalid role");
  const mode = o.mode ?? "synthetic";
  if (mode !== "synthetic" && mode !== "live")
    fail("INVALID_REQUEST", "Invalid mode");
  if (!o.weights || typeof o.weights !== "object" || Array.isArray(o.weights))
    fail("INVALID_REQUEST", "Missing weights");
  const w = o.weights as Record<string, unknown>;
  if (
    Object.keys(w).length !== SIGNAL_KEYS.length ||
    SIGNAL_KEYS.some((k) => {
      const v = w[k];
      return typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 100;
    })
  )
    fail("INVALID_REQUEST", "Four finite weights 0-100 required");
  const interests = o.interests ?? [];
  if (
    !Array.isArray(interests) ||
    interests.length > 6 ||
    interests.some((x) => typeof x !== "string" || x.length > 64)
  )
    fail("INVALID_REQUEST", "Invalid interests");
  const weights = Object.fromEntries(
    SIGNAL_KEYS.map((k) => [k, w[k] as number]),
  ) as Weights;
  return {
    role: role as Role,
    mode: mode as Mode,
    weights,
    founderHandle: optString(o.founderHandle, 64),
    intent: optString(o.intent, 500),
    interests: (interests as string[]).map((x) => x.trim()).filter(Boolean),
  };
}

/**
 * Validate an optional bounded string field.
 * @param v raw value
 * @param max maximum length before trimming
 * @returns the trimmed string, or "" when absent
 */
function optString(v: unknown, max: number): string {
  if (v === undefined) return "";
  if (typeof v !== "string" || v.length > max)
    fail("INVALID_REQUEST", "Invalid text field");
  return v.trim();
}

/**
 * The current synthetic source.
 * @returns prepared rows with their stage and data version
 */
function syntheticPool(): {
  items: Prepared[];
  stage: "preview" | "prepared";
  version: string;
} {
  return { items: PREVIEW, stage: "preview", version: "preview-v1" };
}

/**
 * Project a prepared row to a wire candidate.
 * @param p prepared row
 * @param topics request topics
 * @returns candidate with an unset score and its topic overlap
 */
function project(p: Prepared, topics: string[]): Candidate {
  return { ...p, score: null, overlap: overlap(topics, p.topics) };
}

/**
 * Run one match request against the selected source.
 * @param req validated request
 * @returns ranked candidates and response metadata
 * @throws MatchError with code LIVE_UNAVAILABLE for live mode
 */
export async function executeMatch(req: MatchRequest): Promise<MatchResponse> {
  if (req.mode === "live")
    fail("LIVE_UNAVAILABLE", "Live discovery is not enabled");
  const pool = syntheticPool();
  const { items, topics, status } = selectPrepared(pool.items, req);
  return {
    candidates: rank(
      items.map((p) => project(p, topics)),
      req.weights,
    ),
    meta: {
      schemaVersion: "1",
      requestedMode: req.mode,
      dataMode: "synthetic",
      stage: pool.stage,
      dataVersion: pool.version,
      intentStatus: status,
      ...(status === "unrecognized"
        ? { message: "No exact demo topic recognized; showing role pool." }
        : {}),
    },
  };
}
