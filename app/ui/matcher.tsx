"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { rank } from "@/lib/receipts/rank";
import type { AnalyzeRequest, AnalyzeResponse, MatchResponse, Role, Weights } from "@/lib/receipts/types";
import { AlertsPanel } from "./alerts-panel";
import { AnalysisResult } from "./analysis-result";
import type { Analysis } from "./analysis-result";
import { AnalyzePanel } from "./analyze-panel";
import { CandidateCard } from "./candidate-card";
import { CandidateDrawer } from "./candidate-drawer";
import type { DrawerSection } from "./candidate-drawer";
import { ERRORS, isXProfile, statusLine } from "./copy";
import type { ErrorKey } from "./copy";
import { useFlipList } from "./motion";
import { SearchPanel } from "./search-panel";
import { WeightsPanel } from "./weights-panel";

/** The fields that need a server round trip. Weights re-rank locally. */
export type Query = {
  role: Role;
  intent: string;
  interests: string[];
};

type Props = {
  initial: MatchResponse;
  initialQuery: Query;
  initialWeights: Weights;
  topics: Record<Role, string[]>;
  /** The server has Supabase and msgbubbles set up, so iMessage alerts can be offered. */
  alertsEnabled?: boolean;
};

export default function Matcher({ initial, initialQuery, initialWeights, topics, alertsEnabled = false }: Props) {
  const [query, setQuery] = useState(initialQuery);
  const [weights, setWeights] = useState(initialWeights);
  const [result, setResult] = useState(initial);
  const [resultQuery, setResultQuery] = useState(initialQuery);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [pending, setPending] = useState(false);
  const [succeeded, setSucceeded] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drawerSection, setDrawerSection] = useState<DrawerSection>();
  const latest = useRef(0);
  const list = useRef<HTMLOListElement>(null);
  const inputEpoch = useRef(0);
  const successTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function clearSucceeded() {
    if (successTimer.current !== null) {
      clearTimeout(successTimer.current);
      successTimer.current = null;
    }
    setSucceeded(false);
  }

  useEffect(() => {
    return () => {
      if (successTimer.current !== null) clearTimeout(successTimer.current);
    };
  }, []);

  const candidates = useMemo(() => rank(result.candidates, weights), [result.candidates, weights]);
  // Cards slide to their new place when a weight change re-ranks them.
  useFlipList(list, candidates);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const analyzeSeq = useRef(0);
  // Re-scored with the current weights, like every row in the list.
  const analyzed = useMemo(() => {
    const c = analysis?.state === "done" ? analysis.res.candidate : null;
    return c ? rank([c], weights)[0] : null;
  }, [analysis, weights]);
  const selected =
    candidates.find((c) => c.id === selectedId) ?? (analyzed?.id === selectedId ? analyzed : null);
  const dirty = JSON.stringify(query) !== JSON.stringify(resultQuery);

  async function search() {
    const id = ++latest.current;
    const sent = query;
    const epoch = inputEpoch.current;
    clearSucceeded();
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/match", {
        method: "POST",
        headers: { "content-type": "application/json" },
        // TODO: add a Simulated / Live toggle that sends `mode: "live"` with the demo token in
        // the `x-receipts-live-token` header (LIVE_TOKEN_HEADER). Without the token, and without
        // RECEIPTS_LIVE=1 and EXA_API_KEY on the server, live mode answers 503 LIVE_UNAVAILABLE,
        // so for now the UI leaves mode unset and gets the API default, simulated data.
        body: JSON.stringify({ ...sent, weights }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (id !== latest.current) return;
      if (!res.ok) {
        setError(errorCode(data));
        return;
      }
      setResult(data as MatchResponse);
      setResultQuery(sent);
      // Confirm only when this response still matches the fields on screen.
      if (inputEpoch.current === epoch) {
        setSucceeded(true);
        successTimer.current = setTimeout(() => {
          setSucceeded(false);
          successTimer.current = null;
        }, 1500);
      }
    } catch {
      if (id === latest.current) setError("NETWORK");
    } finally {
      if (id === latest.current) setPending(false);
    }
  }

  /**
   * Check one pasted person against the search on screen. X links get a hint and no request:
   * the API never reads X.
   * @param profile a public profile link or a full name
   */
  async function analyze(profile: string) {
    const id = ++analyzeSeq.current;
    if (isXProfile(profile)) {
      // TODO(backend): for an X handle, try the GitHub account with the same name and use it only if
      // its profile links back to that X account (GitHub's social_accounts). That reads GitHub, never X.
      setAnalysis({ state: "x", profile });
      return;
    }
    setAnalysis({ state: "pending", profile });
    try {
      const body: AnalyzeRequest = { profile, ...query, weights };
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data: unknown = await res.json().catch(() => null);
      if (id !== analyzeSeq.current) return;
      if (!res.ok) {
        // A bare 404 means this server has no /api/analyze route yet.
        setAnalysis({ state: "error", profile, error: res.status === 404 && !data ? "LIVE_UNAVAILABLE" : errorCode(data) });
        return;
      }
      setAnalysis({ state: "done", profile, res: data as AnalyzeResponse, query });
    } catch {
      if (id === analyzeSeq.current) setAnalysis({ state: "error", profile, error: "NETWORK" });
    }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[22rem_minmax(0,1fr)]">
      <aside className="space-y-6">
        <SearchPanel
          query={query}
          onQueryChange={(next) => {
            inputEpoch.current += 1;
            setQuery(next);
            clearSucceeded();
          }}
          suggestions={topics[query.role]}
          pending={pending}
          succeeded={succeeded}
          dirty={dirty}
          onSubmit={search}
        />
        {alertsEnabled && <AlertsPanel query={query} />}
        <AnalyzePanel pending={analysis?.state === "pending"} onAnalyze={analyze} />
        <WeightsPanel weights={weights} onChange={setWeights} />
      </aside>

      <section aria-labelledby="results-title" aria-busy={pending} className="min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="results-title" className="text-lg font-semibold">
            {candidates.length === 1 ? "1 candidate" : `${candidates.length} candidates`}
          </h2>
          <p className="text-sm text-zinc-500">{statusLine(result.meta, resultQuery.role)}</p>
        </div>

        <div className="mt-4 space-y-3" aria-live="polite">
          {result.meta.stage === "preview" && (
            <Notice tone="violet">
              <strong className="font-medium">Preview data.</strong> Scores are illustrative.
            </Notice>
          )}
          {error && <Notice tone="red">{ERRORS[error]}</Notice>}
          {dirty && !pending && !error && (
            <Notice tone="zinc">Your search changed. Press “Update matches” to refresh these results.</Notice>
          )}
        </div>

        {analysis && (
          <AnalysisResult
            analysis={analysis}
            candidate={analyzed}
            stale={analysis.state === "done" && !sameQuery(analysis.query, query)}
            onRecheck={() => analyze(analysis.profile)}
            onOpen={(section) => {
              if (!analyzed) return;
              setSelectedId(analyzed.id);
              setDrawerSection(section);
            }}
            onClear={() => {
              analyzeSeq.current += 1;
              setAnalysis(null);
            }}
          />
        )}

        {candidates.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-zinc-300 px-6 py-12 text-center dark:border-zinc-700">
            <p className="font-medium">No one matches yet</p>
            <p className="mt-1 text-sm text-zinc-500">
              Try fewer topics, or pick one of the suggestions under Topics.
            </p>
          </div>
        ) : (
          <ol ref={list} className={`relative mt-4 space-y-3 transition-opacity ${pending ? "opacity-50" : ""}`}>
            {candidates.map((c, i) => (
              <li key={c.id} data-key={c.id}>
                <CandidateCard
                  candidate={c}
                  position={i + 1}
                  onOpen={(section) => {
                    setSelectedId(c.id);
                    setDrawerSection(section);
                  }}
                />
              </li>
            ))}
          </ol>
        )}
      </section>

      <CandidateDrawer candidate={selected} section={drawerSection} onClose={() => setSelectedId(null)} />
    </div>
  );
}

/** Whether two searches ask the same thing. Weights re-rank locally, so they don't count. */
function sameQuery(a: Query, b: Query): boolean {
  return a.role === b.role && a.intent === b.intent && a.interests.join("\n") === b.interests.join("\n");
}

/**
 * Pull the wire error code out of an error body.
 * @param data parsed JSON body, if any
 * @returns a known error key
 */
function errorCode(data: unknown): ErrorKey {
  const code = (data as { error?: { code?: unknown } } | null)?.error?.code;
  return typeof code === "string" && code in ERRORS ? (code as ErrorKey) : "INTERNAL_ERROR";
}

function Notice({ tone, children }: { tone: "violet" | "red" | "zinc"; children: React.ReactNode }) {
  const tones = {
    violet: "bg-violet-50 text-violet-900 dark:bg-violet-950 dark:text-violet-200",
    red: "bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-300",
    zinc: "bg-zinc-100 text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300",
  };
  return <p className={`rounded-lg px-3 py-2 text-sm ${tones[tone]}`}>{children}</p>;
}
