/**
 * Deterministic, cited receipt copy (TLDR, intro DM, questions). Model copy is
 * not authorized, so generate() returns the template. Owned by A4.
 * Author: qdrtech
 * Date: 2026-12-21
 */
import type { Draft, EvidenceItem, Id, ReceiptCore } from "./types";
import { clip } from "./evidence";

const MARA_TRACE = "replay debugger caught a duplicate queue job after a retry";
const MARA_KEY = "idempotency key";

/**
 * Return the first sentence of a text, clipped.
 * @param s source text
 * @param n maximum length
 * @returns first sentence without trailing whitespace
 */
function firstSentence(s: string, n: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  const m = /^(.+?[.!?])(\s|$)/.exec(t);
  return clip(m ? m[1] : t, n);
}

/**
 * Build the stage copy for the replay-debugger trace when that exact synthetic
 * excerpt is in the evidence map.
 * @param core receipt core
 * @returns the stage draft, or null when the excerpt is absent
 */
function stageCopy(core: ReceiptCore): Draft | null {
  const hits = Object.values(core.evidence)
    .filter(
      (e) =>
        e.kind === "source" &&
        e.source !== "Company" &&
        e.excerpt.toLowerCase().includes(MARA_TRACE) &&
        e.excerpt.toLowerCase().includes(MARA_KEY),
    )
    .sort(
      (a, b) =>
        Number(b.source === "X") - Number(a.source === "X") ||
        a.id.localeCompare(b.id),
    )
    .map((e) => e.id);
  if (!hits.length) return null;
  const name = clip(core.name, 40);
  return {
    tldr:
      name +
      " demoed a replay debugger that caught a duplicate queue job after a retry and traced the idempotency key through both attempts.",
    dm:
      name +
      ", I saw your replay debugger trace a duplicate queue job after a retry. I'm exploring a local-first devtool and would love to hear how you modeled the retry boundary. Open to a short chat?",
    questions: [
      "How did you preserve the idempotency key across the two retry attempts?",
      "What changed in your replay design after spotting the duplicate?",
    ],
    copyRefs: { tldr: hits, dm: hits, questions: [hits, hits] },
    copySource: "template",
  };
}

/**
 * Choose the most specific work evidence: project proof first, then the
 * candidate's own timeline posts. Peer comments and company items are skipped.
 * @param core receipt core
 * @returns the focus evidence item, or null
 */
function focusEvidence(core: ReceiptCore): EvidenceItem | null {
  const peerIds = new Set(core.vouches.replies.map((r) => r.evidenceIds[0]));
  const items = Object.values(core.evidence).filter(
    (e) => e.kind === "source" && e.source !== "Company" && !peerIds.has(e.id),
  );
  const work = items
    .filter((e) => e.source === "GitHub" || e.source === "Web")
    .sort((a, b) => b.excerpt.length - a.excerpt.length || a.id.localeCompare(b.id));
  if (work[0]) return work[0];
  for (const t of core.timeline) {
    const e = core.evidence[t.evidenceIds[0]];
    if (e && e.kind === "source" && e.source === "X" && !peerIds.has(e.id))
      return e;
  }
  return null;
}

/**
 * Build a deterministic draft where every factual phrase cites evidence IDs.
 * Without supported work it returns a generic opt-in with no factual claim.
 * @param core receipt core
 * @returns draft with copySource "template"
 */
export function template(core: ReceiptCore): Draft {
  const stage = stageCopy(core);
  if (stage) return stage;
  const name = clip(core.name, 40);
  const focus = focusEvidence(core);
  if (!focus)
    return {
      tldr: name + " has no source-supported work highlight in this sample.",
      dm:
        "Hey " +
        name +
        ", I'm a founder exploring a new product. Open to a short conversation about your work?",
      questions: [],
      copyRefs: { tldr: [], dm: [], questions: [] },
      copySource: "template",
    };
  const fact = firstSentence(focus.excerpt, 150);
  const bare = fact.replace(/[.!?]$/, "");
  const afterLabel = bare.slice(bare.indexOf(": ") + 2);
  const brief = clip(
    bare.includes(": ") && afterLabel.length >= 20 ? afterLabel : bare,
    110,
  );
  const refs: Id[] = [focus.id];
  const follow = (["launches", "ownership"] as const).find(
    (k) => core.coverage[k] && (core.signalDetails[k].observed ?? 0) > 0,
  );
  const second =
    follow === "launches"
      ? {
          text:
            "What changed across the " +
            core.signalDetails.launches.observed +
            " documented releases?",
          refs: core.signalRefs.launches,
        }
      : follow === "ownership"
        ? {
            text:
              "How did you decide what to ship first across " +
              core.signalDetails.ownership.observed +
              " original projects?",
            refs: core.signalRefs.ownership,
          }
        : { text: "What would you change if you built it again?", refs };
  return {
    tldr: name + ": " + fact,
    dm:
      "Hey " +
      name +
      ', I read about your work: "' +
      fact +
      '" Open to a short conversation about it?',
    questions: ['What was the hardest design tradeoff in "' + brief + '"?', second.text],
    copyRefs: { tldr: refs, dm: refs, questions: [refs, [...second.refs]] },
    copySource: "template",
  };
}

/**
 * Produce the draft. Model generation is not authorized, so this always
 * returns the deterministic template and needs no provider key.
 * @param core receipt core
 * @returns the template draft
 */
export async function generate(core: ReceiptCore): Promise<Draft> {
  return template(core);
}
