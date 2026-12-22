/**
 * Pure, browser-safe preference scoring, ranking and intent topic matching for Receipts.
 * Author: qdrtech
 * Date: 2026-12-21
 */
import { SIGNAL_KEYS } from "./types";
import type {
  Signals,
  Coverage,
  Weights,
  Candidate,
  Prepared,
  MatchRequest,
  MatchMeta,
} from "./types";

export const PRESETS = {
  balanced: { resilience: 25, launches: 25, online: 25, ownership: 25 },
  "grit-max": { resilience: 70, launches: 10, online: 10, ownership: 10 },
  "launch-proven": { resilience: 10, launches: 70, online: 10, ownership: 10 },
} satisfies Record<string, Weights>;

/**
 * Weighted mean of covered signals with positive weight.
 * @param sig observed signal values
 * @param coverage which signals were actually measured
 * @param weights founder preference weights; all zero means balanced
 * @returns rounded preference-fit score, or null when nothing covered carries weight
 */
export function score(
  sig: Signals,
  coverage: Coverage,
  weights: Weights,
): number | null {
  const w = SIGNAL_KEYS.every((k) => weights[k] === 0)
    ? PRESETS.balanced
    : weights;
  let num = 0;
  let den = 0;
  for (const k of SIGNAL_KEYS) {
    if (!coverage[k] || w[k] <= 0) continue;
    num += w[k] * sig[k];
    den += w[k];
  }
  return den === 0 ? null : Math.round(num / den);
}

/**
 * Scores and sorts candidates without mutating the input list or objects.
 * Scored rows come first by score desc then ID; null scores go last, live rows keep input order.
 * @param candidates the original provider-ordered list, never a previously sorted result
 * @param weights founder preference weights
 * @returns new array of new candidate objects with score set
 */
export function rank(candidates: Candidate[], weights: Weights): Candidate[] {
  return candidates
    .map((c, i) => ({
      c: { ...c, score: score(c.sig, c.coverage, weights) },
      i,
    }))
    .sort((a, b) => {
      if (a.c.score === null && b.c.score === null) {
        if (a.c.mode === "live" && b.c.mode === "live") return a.i - b.i;
        return a.c.id.localeCompare(b.c.id);
      }
      if (a.c.score === null) return 1;
      if (b.c.score === null) return -1;
      return b.c.score - a.c.score || a.c.id.localeCompare(b.c.id);
    })
    .map((x) => x.c);
}

/**
 * Normalise a topic for comparison: lowercase, with `-` and `_` read as spaces.
 * @param s topic text
 * @returns the comparable form of the topic
 */
export const norm = (s: string) =>
  s.toLowerCase().replace(/[-_]+/g, " ").trim();

/**
 * Requested topics that the candidate also has, compared case- and dash-insensitively.
 * @param topics requested topics, in request spelling
 * @param candidateTopics the candidate's evidenced work topics
 * @returns deduplicated requested topics that match
 */
export function overlap(topics: string[], candidateTopics: string[]): string[] {
  const known = new Set(candidateTopics.map(norm));
  return [...new Set(topics.filter((x) => known.has(norm(x))))];
}

/**
 * Filters the prepared pool by role, then by explicit interests plus topics found in intent text.
 * @param pool prepared synthetic candidates
 * @param req parsed match request
 * @returns matching items, the topics used, and the intent status
 */
export function selectPrepared(
  pool: Prepared[],
  req: MatchRequest,
): { items: Prepared[]; topics: string[]; status: MatchMeta["intentStatus"] } {
  const rolePool = pool.filter((p) => p.role === req.role);
  const known = [...new Set(rolePool.flatMap((p) => p.topics))];
  const explicit = req.interests;
  const inferred = known.filter((t) => norm(req.intent).includes(norm(t)));
  const topics = [...new Set([...explicit, ...inferred])];
  if (!topics.length)
    return {
      items: rolePool,
      topics: [],
      status: req.intent.trim() ? "unrecognized" : "none",
    };
  const items = rolePool.filter((p) => overlap(topics, p.topics).length > 0);
  return { items, topics, status: items.length ? "matched" : "no_match" };
}
