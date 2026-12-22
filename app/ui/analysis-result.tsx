import type { AnalyzeFit, AnalyzeResponse, Candidate } from "@/lib/receipts/types";
import type { Query } from "./matcher";
import { CandidateCard } from "./candidate-card";
import type { DrawerSection } from "./candidate-drawer";
import { ANALYZE_ERRORS, ANALYZE_STATUS } from "./copy";
import type { ErrorKey } from "./copy";

/** Where a check of one pasted profile stands. "x" is an X link, answered without a request. */
export type Analysis =
  | { state: "pending"; profile: string }
  | { state: "done"; profile: string; res: AnalyzeResponse; query: Query }
  | { state: "error"; profile: string; error: ErrorKey }
  | { state: "x"; profile: string };

type Props = {
  analysis: Analysis;
  /** The checked person, re-scored with the current weights; null unless the check found them. */
  candidate: Candidate | null;
  /** The search has changed since this check, so its fit is for the old topics. */
  stale: boolean;
  onOpen: (section?: DrawerSection) => void;
  onRecheck: () => void;
  onClear: () => void;
};

/** The checked person, shown on their own above the ranked list. */
export function AnalysisResult({ analysis, candidate, stale, onOpen, onRecheck, onClear }: Props) {
  const status = analysis.state === "done" ? analysis.res.meta.status : null;
  return (
    <section
      aria-labelledby="analysis-title"
      className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-900/40"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h3 id="analysis-title" className="min-w-0 text-sm font-medium">
          Checked <span className="font-normal break-all text-zinc-500">{analysis.profile}</span>
        </h3>
        <button
          type="button"
          onClick={onClear}
          className="shrink-0 text-xs text-zinc-500 underline-offset-2 hover:text-zinc-900 hover:underline dark:hover:text-zinc-100"
        >
          Clear
        </button>
      </div>

      <div aria-live="polite">
        {analysis.state === "pending" && <p className="mt-2 text-sm text-zinc-500">Checking their public work…</p>}
        {analysis.state === "x" && <Message>{ANALYZE_STATUS.x}</Message>}
        {analysis.state === "error" && <Message>{ANALYZE_ERRORS[analysis.error]}</Message>}
        {status && status !== "ok" && <Message>{ANALYZE_STATUS[status]}</Message>}
        {stale && (
          <p className="mt-2 rounded-lg bg-zinc-100 px-3 py-2 text-sm text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
            Your search changed since this check.{" "}
            <button type="button" onClick={onRecheck} className="font-medium underline underline-offset-2">
              Check again
            </button>
          </p>
        )}
        {status === "ok" && candidate && analysis.state === "done" && (
          <>
            <div className="mt-3">
              <CandidateCard candidate={candidate} onOpen={onOpen} />
            </div>
            <Fit fit={analysis.res.fit} onEvidence={() => onOpen("evidence")} />
          </>
        )}
      </div>
    </section>
  );
}

function Message({ children }: { children: React.ReactNode }) {
  return <p className="mt-2 text-sm text-zinc-700 dark:text-zinc-300">{children}</p>;
}

/** Which of the search's topics their work shows, with a way into the evidence, and which it doesn't. */
function Fit({ fit, onEvidence }: { fit: AnalyzeFit; onEvidence: () => void }) {
  if (fit.matched.length === 0 && fit.missing.length === 0)
    return <p className="mt-3 text-xs text-zinc-500">Add topics to your search to see which ones their work shows.</p>;
  return (
    <div className="mt-3 space-y-2 text-xs">
      {fit.matched.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-zinc-500">Their work shows</span>
          {fit.matched.map((m) => (
            <button
              key={m.topic}
              type="button"
              onClick={onEvidence}
              aria-haspopup="dialog"
              aria-label={`${m.topic}: ${m.evidenceIds.length} ${m.evidenceIds.length === 1 ? "source" : "sources"}. Open evidence.`}
              className="rounded-md bg-emerald-50 px-2 py-0.5 font-medium text-emerald-800 ring-1 ring-emerald-600/20 ring-inset hover:bg-emerald-100 dark:bg-emerald-950 dark:text-emerald-300 dark:ring-emerald-400/20 dark:hover:bg-emerald-900"
            >
              <span aria-hidden>✓ </span>
              {m.topic} <span className="tabular-nums opacity-70">{m.evidenceIds.length}</span>
            </button>
          ))}
        </div>
      )}
      {fit.missing.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-zinc-500">No evidence found for</span>
            {fit.missing.map((t) => (
              <span
                key={t}
                className="rounded-md border border-dashed border-zinc-300 px-2 py-0.5 text-zinc-500 dark:border-zinc-700"
              >
                {t}
              </span>
            ))}
          </div>
          <p className="text-zinc-500">
            Missing evidence isn&apos;t proof they lack it, only that their public work we found doesn&apos;t show it.
          </p>
        </>
      )}
    </div>
  );
}
