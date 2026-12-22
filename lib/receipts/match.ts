/**
 * Server-side composition for POST /api/match: request validation, source
 * selection, projection and ranking. Owned by A1.
 * Author: qdrtech
 * Date: 2026-12-21
 */
import { timingSafeEqual } from "node:crypto";
import { SIGNAL_KEYS } from "./types";
import type {
  Candidate,
  Discover,
  ErrorResponse,
  LiveMeta,
  MatchRequest,
  MatchResponse,
  Mode,
  Prepared,
  PreparedSnapshot,
  RawCandidate,
  Role,
  Weights,
} from "./types";
import { PREVIEW } from "./preview";
import { overlap, rank, score, selectPrepared } from "./rank";
import { extract, validatePrepared } from "./evidence";
import { template } from "./copy";
import { discoverLive, MAX_LIVE_RESULTS } from "./exa";
import prepared from "./prepared.json";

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

const LIVE_ID_PREFIX = "live-";

export interface SyntheticPool {
  items: Prepared[];
  stage: "preview" | "prepared";
  version: string;
}

/**
 * Check a prepared snapshot envelope and every row, or fall back to the
 * labeled preview, so the API never calls a broken snapshot prepared.
 * @param snap parsed prepared.json content
 * @returns the snapshot rows as stage "prepared", or PREVIEW as stage "preview"
 */
export function loadSnapshot(snap: unknown): SyntheticPool {
  try {
    if (!snap || typeof snap !== "object" || Array.isArray(snap))
      throw new Error("snapshot is not an object");
    const s = snap as Partial<PreparedSnapshot>;
    if (typeof s.version !== "string" || !s.version.trim())
      throw new Error("snapshot version is missing");
    if (s.mode !== "synthetic") throw new Error("snapshot mode is not synthetic");
    if (!Array.isArray(s.candidates) || !s.candidates.length)
      throw new Error("snapshot has no candidates");
    const ids = new Set<string>();
    for (const p of s.candidates) {
      if (!p || typeof p !== "object") throw new Error("snapshot row is not an object");
      if (p.mode !== "synthetic")
        throw new Error("snapshot row " + String(p.id) + " is not synthetic");
      if (ids.has(p.id)) throw new Error("duplicate snapshot id " + p.id);
      if (p.id.startsWith(LIVE_ID_PREFIX))
        throw new Error("snapshot id " + p.id + " uses the live prefix");
      ids.add(p.id);
      validatePrepared(p);
    }
    return { items: s.candidates, stage: "prepared", version: s.version };
  } catch (e) {
    console.error("prepared snapshot rejected; serving preview", e);
    return { items: PREVIEW, stage: "preview", version: "preview-v1" };
  }
}

const SYNTHETIC = loadSnapshot(prepared);

/**
 * The current synthetic source.
 * @returns prepared rows with their stage and data version
 */
function syntheticPool(): SyntheticPool {
  return SYNTHETIC;
}

/**
 * The request topics: explicit interests plus known role topics found in the
 * intent, inferred the same way as a synthetic search.
 * @param req role, intent and interests of a validated request
 * @returns deduplicated topics in request spelling
 */
export function intentTopics(
  req: Pick<MatchRequest, "role" | "intent" | "interests">,
): string[] {
  return selectPrepared(syntheticPool().items, {
    ...req,
    founderHandle: "",
    weights: { resilience: 0, launches: 0, online: 0, ownership: 0 },
    mode: "synthetic",
  }).topics;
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

const LIVE_CODES: readonly MatchErrorCode[] = [
  "LIVE_UNAVAILABLE",
  "LIVE_FAILED",
  "LIVE_TIMEOUT",
];

/**
 * Call the live provider and map its failures to wire error codes.
 * @param req validated live request
 * @param source live provider to call
 * @returns normalized live raw candidates
 * @throws MatchError with LIVE_UNAVAILABLE, LIVE_FAILED or LIVE_TIMEOUT
 */
async function discover(
  req: MatchRequest,
  source: Discover,
): Promise<RawCandidate[]> {
  try {
    return await source({
      role: req.role,
      intent: req.intent,
      interests: req.interests,
      limit: MAX_LIVE_RESULTS,
    });
  } catch (e) {
    liveFailure(e);
  }
}

/**
 * Map a live provider error to a MatchError. A coded LIVE_* error keeps its
 * code; anything else becomes LIVE_FAILED. Provider text is never passed on.
 * @param e error thrown by a live provider
 * @returns never
 * @throws MatchError with LIVE_UNAVAILABLE, LIVE_FAILED or LIVE_TIMEOUT
 */
export function liveFailure(e: unknown): never {
  const code = (e as { code?: unknown } | null)?.code;
  if (LIVE_CODES.includes(code as MatchErrorCode))
    fail(code as MatchErrorCode, "Live discovery failed");
  console.error("live discovery failed", e);
  fail("LIVE_FAILED", "Live discovery failed");
}

/**
 * Turn one live raw candidate into a validated prepared row.
 * @param raw live raw candidate
 * @returns the prepared row, or null when extraction or validation fails
 */
export function prepareLive(raw: RawCandidate): Prepared | null {
  try {
    const core = extract(raw);
    const p: Prepared = { ...core, ...template(core) };
    validatePrepared(p);
    return p;
  } catch (e) {
    console.error("live row dropped", raw.id, e);
    return null;
  }
}

/**
 * Caller context. The HTTP layer passes liveToken and mixed; discover replaces
 * the live provider and defaults to discoverLive. mixed adds live rows to a
 * synthetic search and is set only by the HTTP layer, so a page render never
 * spends a live call.
 */
export interface MatchOptions {
  liveToken?: string | null;
  discover?: Discover;
  mixed?: boolean;
}

export const LIVE_TOKEN_HEADER = "x-receipts-live-token";
const DEFAULT_LIVE_MAX = 25;
let liveCalls = 0;

/**
 * Compare two secrets in constant time.
 * @param given value from the request
 * @param expected configured value
 * @returns true only when both have the same bytes
 */
function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Read the per-process live call cap.
 * @returns RECEIPTS_LIVE_MAX as a non-negative integer, else 25
 */
function liveMax(): number {
  const raw = process.env.RECEIPTS_LIVE_MAX;
  const n = raw === undefined || raw.trim() === "" ? NaN : Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : DEFAULT_LIVE_MAX;
}

/**
 * Allow one paid live call or refuse. Checks RECEIPTS_LIVE_TOKEN when set,
 * then spends one call from the per-process RECEIPTS_LIVE_MAX budget.
 * @param opts caller context with the request token
 * @throws MatchError with LIVE_UNAVAILABLE when the token or budget fails
 */
function guardLive(opts: MatchOptions): void {
  const expected = process.env.RECEIPTS_LIVE_TOKEN;
  if (expected && !sameSecret(opts.liveToken ?? "", expected))
    fail("LIVE_UNAVAILABLE", "Live discovery is not authorized");
  spendLiveCall();
}

/**
 * Spend one call from the per-process RECEIPTS_LIVE_MAX budget.
 * @throws MatchError with LIVE_UNAVAILABLE when the budget is spent
 */
export function spendLiveCall(): void {
  if (liveCalls >= liveMax())
    fail("LIVE_UNAVAILABLE", "Live discovery budget is spent");
  liveCalls += 1;
}

/**
 * Read how many live calls this process has spent from RECEIPTS_LIVE_MAX.
 * @returns the number of spent live calls
 */
export function liveCallsSpent(): number {
  return liveCalls;
}

/**
 * Check whether a request has search text for live discovery.
 * @param req validated request
 * @returns true when intent or interests are non-empty
 */
function hasQuery(req: MatchRequest): boolean {
  return req.intent !== "" || req.interests.length > 0;
}

/**
 * Decide whether the HTTP layer runs a synthetic search in mixed mode.
 * Mixed mode is server-decided and needs no RECEIPTS_LIVE_TOKEN.
 * @param req validated request
 * @returns true when RECEIPTS_LIVE is "1", EXA_API_KEY is set, mode is
 * synthetic and the request has an intent or interests
 */
export function mixedEnabled(req: MatchRequest): boolean {
  return (
    process.env.RECEIPTS_LIVE === "1" &&
    Boolean(process.env.EXA_API_KEY) &&
    req.mode === "synthetic" &&
    hasQuery(req)
  );
}

const LIVE_STATUS: Record<MatchErrorCode, LiveMeta["status"]> = {
  INVALID_REQUEST: "failed",
  LIVE_UNAVAILABLE: "unavailable",
  LIVE_FAILED: "failed",
  LIVE_TIMEOUT: "timeout",
  INTERNAL_ERROR: "failed",
};

/**
 * Fetch live rows for a mixed search. Spends one capped call, needs no token,
 * and turns every live failure into a status.
 * @param req validated synthetic request with search text
 * @param opts caller context with the optional provider
 * @returns validated live rows in provider order, with IDs that carry the
 * live prefix, and the live status
 */
async function mixedLive(
  req: MatchRequest,
  opts: MatchOptions,
): Promise<{ items: Prepared[]; status: LiveMeta["status"] }> {
  if (!hasQuery(req)) return { items: [], status: "off" };
  let raw: RawCandidate[];
  try {
    spendLiveCall();
    raw = await discover(req, opts.discover ?? discoverLive);
  } catch (e) {
    if (e instanceof MatchError) return { items: [], status: LIVE_STATUS[e.code] };
    throw e;
  }
  const items = raw
    .filter((c) => c.mode === "live")
    .map(prepareLive)
    .filter((p): p is Prepared => p !== null)
    .map((p) =>
      p.id.startsWith(LIVE_ID_PREFIX) ? p : { ...p, id: LIVE_ID_PREFIX + p.id },
    );
  return { items, status: "ok" };
}

/**
 * Write the live part of the mixed-mode message.
 * @param live live status and row count
 * @returns a short safe message, or "" when nothing needs saying
 */
function liveMessage(live: LiveMeta): string {
  if (live.status === "off") return "";
  if (live.status !== "ok")
    return "Live search was unavailable for this request; showing simulated results only.";
  return live.count ? "" : "Live search found no attributable work for this request.";
}

/**
 * Run one live match: guard, discover, extract, draft, validate, score.
 * Candidates keep provider order and are not sorted, so a client that re-ranks
 * from response order keeps provider order for unscored live rows.
 * @param req validated live request
 * @param opts caller context with the request token and optional provider
 * @returns scored live candidates in provider order and live metadata
 * @throws MatchError with a LIVE_* code when the guard or discovery fails
 */
async function executeLive(
  req: MatchRequest,
  opts: MatchOptions,
): Promise<MatchResponse> {
  guardLive(opts);
  const raw = await discover(req, opts.discover ?? discoverLive);
  const items = raw
    .filter((c) => c.mode === "live")
    .map(prepareLive)
    .filter((p): p is Prepared => p !== null);
  return {
    candidates: items.map((p) => ({
      ...project(p, req.interests),
      score: score(p.sig, p.coverage, req.weights),
    })),
    meta: {
      schemaVersion: "1",
      requestedMode: "live",
      dataMode: "live",
      stage: "live",
      dataVersion: "live-" + new Date().toISOString(),
      intentStatus: "live",
      ...(items.length ? {} : { message: "No attributable work found." }),
    },
  };
}

/**
 * Run one match request against the selected source.
 * @param req validated request
 * @param opts caller context; liveToken is checked in live mode, and mixed
 * adds live rows to a synthetic search without failing on live errors
 * @returns ranked candidates and response metadata
 * @throws MatchError with a LIVE_* code when explicit live discovery fails
 */
export async function executeMatch(
  req: MatchRequest,
  opts: MatchOptions = {},
): Promise<MatchResponse> {
  if (req.mode === "live") return executeLive(req, opts);
  const pool = syntheticPool();
  const { items, topics, status } = selectPrepared(pool.items, req);
  const synthetic = items.map((p) => project(p, topics));
  const syntheticMessage =
    status === "unrecognized"
      ? "No exact demo topic recognized; showing role pool."
      : "";
  if (!opts.mixed)
    return {
      candidates: rank(synthetic, req.weights),
      meta: {
        schemaVersion: "1",
        requestedMode: req.mode,
        dataMode: "synthetic",
        stage: pool.stage,
        dataVersion: pool.version,
        intentStatus: status,
        ...(syntheticMessage ? { message: syntheticMessage } : {}),
      },
    };
  const found = await mixedLive(req, opts);
  const live: LiveMeta = { status: found.status, count: found.items.length };
  const mixed = live.count > 0;
  const message = [syntheticMessage, liveMessage(live)].filter(Boolean).join(" ");
  return {
    candidates: rank(
      [...synthetic, ...found.items.map((p) => project(p, topics))],
      req.weights,
    ),
    meta: {
      schemaVersion: "1",
      requestedMode: req.mode,
      dataMode: mixed ? "mixed" : "synthetic",
      stage: mixed ? "mixed" : pool.stage,
      dataVersion: mixed
        ? pool.version + "+live-" + new Date().toISOString()
        : pool.version,
      intentStatus: status,
      ...(message ? { message } : {}),
      live,
    },
  };
}
