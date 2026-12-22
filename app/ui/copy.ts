import type {
  CompanyCheck,
  ErrorResponse,
  MatchMeta,
  PeerReply,
  Role,
  SignalKey,
} from "@/lib/receipts/types";
import type { PRESETS } from "@/lib/receipts/rank";

/**
 * Labels for each kind of peer reply the API returns. Typed by PeerReply["kind"], so a new kind
 * from the backend fails the type check until it gets a label here.
 */
// TODO: add praise or industry endorsements here if the backend starts returning them (asked on
// #15). Generic praise exists in the raw data as kind "generic", but evidence.ts drops it today.
export const PEER_KINDS: Record<PeerReply["kind"], { label: string; plural: string }> = {
  substantive_question: { label: "Question", plural: "Questions" },
  specific_feedback: { label: "Feedback", plural: "Feedback" },
};

/** Plain-language names for each signal, matching how the backend counts it. */
export const SIGNALS: Record<SignalKey, { label: string; hint: string }> = {
  resilience: {
    label: "Resilience",
    hint: "Kept shipping demos before anyone liked them",
  },
  launches: { label: "Launches", hint: "Distinct releases of their own projects" },
  online: { label: "Building in public", hint: "Days with demo or work posts" },
  ownership: { label: "Ownership", hint: "Shipped original projects they own" },
};

export const PRESET_LABELS: Record<keyof typeof PRESETS, string> = {
  balanced: "Balanced",
  "grit-max": "Grit",
  "launch-proven": "Launch-proven",
};

export const ROLES: Record<Role, string> = {
  eng: "Engineering",
  gtm: "Go-to-market",
};

export const VERDICTS: Record<
  CompanyCheck["verdict"],
  { label: string; className: string }
> = {
  SHIPPED: {
    // Company activity, not the person's: the backend can't prove they contributed.
    label: "Company shipped during their tenure",
    className:
      "bg-emerald-50 text-emerald-800 ring-emerald-600/20 dark:bg-emerald-950 dark:text-emerald-300 dark:ring-emerald-400/20",
  },
  QUIET: {
    label: "Company quiet during their tenure",
    className:
      "bg-amber-50 text-amber-800 ring-amber-600/20 dark:bg-amber-950 dark:text-amber-300 dark:ring-amber-400/20",
  },
  "NO PRIOR CO": {
    label: "No prior company",
    className:
      "bg-zinc-50 text-zinc-700 ring-zinc-500/20 dark:bg-zinc-900 dark:text-zinc-300 dark:ring-zinc-400/20",
  },
  UNKNOWN: {
    label: "Company history unknown",
    className:
      "bg-zinc-50 text-zinc-700 ring-zinc-500/20 dark:bg-zinc-900 dark:text-zinc-300 dark:ring-zinc-400/20",
  },
};

export type ErrorKey = ErrorResponse["error"]["code"] | "NETWORK";

export const ERRORS: Record<ErrorKey, string> = {
  INVALID_REQUEST: "The search didn't validate. Check the fields and try again.",
  LIVE_UNAVAILABLE:
    "Live search isn't turned on for this server yet.",
  LIVE_FAILED: "Live search failed. Try again in a moment.",
  LIVE_TIMEOUT: "Live search took too long to answer. Try again.",
  INTERNAL_ERROR: "The match service hit an error. Try again.",
  NETWORK: "Couldn't reach the match service. Check that the server is running.",
};

/**
 * One-line description of how the result set was chosen.
 * @param meta response metadata
 * @param role role the results are for
 * @returns a short status sentence
 */
export function statusLine(meta: MatchMeta, role: Role): string {
  switch (meta.intentStatus) {
    case "matched":
      return "People who share at least one of your topics.";
    case "unrecognized":
      return meta.message ?? "No known topic in your description, so this is everyone.";
    case "no_match":
      return "Nobody in the pool shares these topics.";
    case "live":
      return "Live results.";
    default:
      return `Everyone in the ${ROLES[role].toLowerCase()} pool.`;
  }
}

const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

/**
 * Format an ISO date for display; the backend may send null.
 * @param iso ISO 8601 string or null
 * @returns e.g. "Dec 20, 2026", or "Undated"
 */
export function formatDate(iso: string | null): string {
  if (!iso) return "Undated";
  const t = Date.parse(iso);
  return Number.isNaN(t) ? "Undated" : dateFormat.format(t);
}
