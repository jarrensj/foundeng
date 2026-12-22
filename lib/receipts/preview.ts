/**
 * R1 preview rows: three fictional, illustrative receipts the UI can render
 * before computed receipts exist. Scores are not derived. Owned by A0.
 * Author: qdrtech
 * Date: 2026-12-21
 */
import type {
  Prepared,
  Role,
  Signals,
  SignalDetails,
  SignalRefs,
} from "./types";
import { SIGNAL_KEYS } from "./types";
import { SAMPLE_PFP } from "./synthetic";

const date = "2026-12-20T12:00:00Z";
const covered = {
  resilience: true,
  launches: true,
  online: true,
  ownership: true,
};
const noSocials = { x: null, github: null, site: null };

/**
 * Build one illustrative preview row.
 * @param id stable candidate ID
 * @param name fictional display name
 * @param handle display handle
 * @param role candidate role
 * @param sig illustrative signal values
 * @param topics work topics for intent matching
 * @param headline card headline
 * @param artifact work artifact named in the draft copy
 * @param fact the single fictional fact behind the row
 * @returns a complete Prepared row with one synthetic evidence item
 */
function row(
  id: string,
  name: string,
  handle: string,
  role: Role,
  sig: Signals,
  topics: string[],
  headline: string,
  artifact: string,
  fact: string,
): Prepared {
  const ref = id + ":preview:project";
  const detail = Object.fromEntries(
    SIGNAL_KEYS.map((k) => [
      k,
      {
        observed: null,
        cap: 100,
        unit: "preview score",
        scope: "illustrative preview",
      },
    ]),
  ) as SignalDetails;
  const refs = Object.fromEntries(
    SIGNAL_KEYS.map((k) => [k, [] as string[]]),
  ) as SignalRefs;
  return {
    id,
    name,
    handle,
    role,
    mode: "synthetic",
    pfp: SAMPLE_PFP[id] ?? null,
    socials: noSocials,
    topics,
    headline,
    sig,
    coverage: covered,
    signalDetails: detail,
    signalRefs: refs,
    company: {
      handle: null,
      verdict: "UNKNOWN",
      note: "Preview only",
      evidenceIds: [],
    },
    github: role === "eng" ? "Illustrative project activity" : null,
    timeline: [
      {
        id: ref,
        date,
        src: role === "eng" ? "GitHub" : "Web",
        text: fact,
        evidenceIds: [ref],
      },
    ],
    badges: [],
    vouches: { n: 0, companies: [], replies: [], praise: [] },
    tweets: [],
    evidence: {
      [ref]: {
        id: ref,
        source: role === "eng" ? "GitHub" : "Web",
        kind: "source",
        url: null,
        at: date,
        excerpt: fact,
        claim: fact,
        provenance: "synthetic",
        sourceIds: [],
      },
    },
    tldr: fact,
    dm:
      "Hey " +
      name +
      ", I saw your work on " +
      artifact +
      ". Open to a short conversation about it?",
    questions: [
      "What tradeoff did you make in " + artifact + "?",
      "What would you improve if you built it again?",
    ],
    copyRefs: { tldr: [ref], dm: [ref], questions: [[ref], [ref]] },
    copySource: "template",
  };
}

export const PREVIEW: Prepared[] = [
  row(
    "kai",
    "Kai",
    "@kai_ships",
    "eng",
    { resilience: 40, launches: 100, online: 90, ownership: 100 },
    ["local-first", "devtools", "distributed systems"],
    "Four documented releases",
    "typed sync SDK",
    "Published four versions of a typed sync SDK.",
  ),
  row(
    "mara",
    "Mara",
    "@mara_traces",
    "eng",
    { resilience: 100, launches: 25, online: 94, ownership: 75 },
    ["local-first", "devtools", "distributed systems"],
    "187-day public demo streak",
    "replay debugger",
    "Demonstrated a replay debugger catching a duplicated queue job after a retry.",
  ),
  row(
    "dani",
    "Dani",
    "@dani_grows",
    "gtm",
    { resilience: 20, launches: 100, online: 60, ownership: 100 },
    ["growth", "developer tools", "campaigns"],
    "Four campaign releases",
    "onboarding experiment",
    "Documented an onboarding campaign experiment.",
  ),
];
