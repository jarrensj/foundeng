import type {
  CompanyCheck,
  ErrorResponse,
  MatchMeta,
  PeerReply,
  Role,
  SignalKey,
} from "@/lib/receipts/types";
import type { AlertsErrorCode } from "@/lib/alerts/signup";
import type { PRESETS } from "@/lib/receipts/rank";

/**
 * Labels for each kind of peer reply the API returns. Typed by PeerReply["kind"], so a new kind
 * from the backend fails the type check until it gets a label here.
 */
// TODO: add a label for verified industry endorsements if the backend adds them (asked on #17).
export const PEER_KINDS: Record<PeerReply["kind"], { label: string; plural: string }> = {
  substantive_question: { label: "Question", plural: "Questions" },
  specific_feedback: { label: "Feedback", plural: "Feedback" },
  praise: { label: "Praise", plural: "Praise" },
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

/** Messages for signing up for iMessage alerts (POST /api/alerts). */
export const ALERT_ERRORS: Record<AlertsErrorCode | "NETWORK", string> = {
  INVALID_REQUEST: "Describe what you're building or add a topic, and tick the box, then try again.",
  INVALID_PHONE: "That doesn't look like a number we can text. Include the country code outside the US.",
  TOO_MANY_ALERTS: "This number already has the most alerts it can. Stop one from a past text first.",
  TRY_LATER: "Too many sign-ups right now. Try again in a little while.",
  CANNOT_TEXT: "We can't text this number right now. Try another number.",
  OPTED_OUT: "This number replied STOP to our texts. Text START to the number we text from, then try again.",
  SEND_FAILED: "The confirmation text didn't go through, so nothing was saved. Try again.",
  ALERTS_UNAVAILABLE: "Alerts aren't set up on this server yet.",
  INTERNAL_ERROR: "Something went wrong saving your alert. Try again.",
  NETWORK: "Couldn't reach the server. Check your connection.",
};

/** Messages for checking one pasted profile (POST /api/analyze). */
export const ANALYZE_ERRORS: Record<ErrorKey, string> = {
  INVALID_REQUEST: "Paste a public profile link or a full name, up to 300 characters.",
  LIVE_UNAVAILABLE: "Profile checks aren't available on this server right now.",
  LIVE_FAILED: "The profile check failed. Try again in a moment.",
  LIVE_TIMEOUT: "The profile check took too long. Try again.",
  INTERNAL_ERROR: "The profile check hit an error. Try again.",
  NETWORK: "Couldn't reach the server. Check that it is running.",
};

export const ANALYZE_STATUS = {
  // The API never fetches X. X's developer terms don't allow using its content to evaluate people.
  x: "We don't read X profiles: X's terms don't allow using its posts to evaluate people. Paste their GitHub, personal site or full name instead.",
  unsupported_source: "We don't read that site. Paste their GitHub, personal site or full name instead.",
  not_found: "We couldn't find public work we can attribute to this person. Try their GitHub or personal site.",
} as const;

/**
 * Whether a pasted profile is an X account: an x.com or twitter.com link, or an @handle.
 * @param profile what the founder pasted
 * @returns true when it should get the "we don't read X" hint instead of a request
 */
export function isXProfile(profile: string): boolean {
  const t = profile.trim();
  // A trailing dot ("x.com.") is the same host, so it counts too.
  return /^@\w{1,15}$/.test(t) || /^(https?:\/\/)?((www|mobile)\.)?(x|twitter)\.com\.*(\/|$)/i.test(t);
}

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
