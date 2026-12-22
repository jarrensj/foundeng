import { useEffect, useRef, useState } from "react";
import { SIGNAL_KEYS } from "@/lib/receipts/types";
import type { Candidate, EvidenceItem } from "@/lib/receipts/types";
import { SIGNALS, formatDate } from "./copy";
import { Avatar, VerdictTag } from "./candidate-card";

type Props = {
  candidate: Candidate | null;
  onClose: () => void;
};

const DRAWER_MS = 220;

function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Right-hand drawer with everything behind one candidate's score. */
export function CandidateDrawer({ candidate, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  // Keep the last candidate mounted until the exit slide finishes, so the panel
  // doesn't empty out while it is still travelling off-screen.
  const [held, setHeld] = useState<Candidate | null>(candidate);
  if (candidate && held !== candidate) setHeld(candidate);
  const shown = candidate ?? held;
  const clearExit = useRef(0);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (candidate) window.clearTimeout(clearExit.current);
    if (candidate && !dialog.open) dialog.showModal();
    if (!candidate && dialog.open) dialog.close();
    document.documentElement.style.overflow = shown ? "hidden" : "";
    return () => {
      document.documentElement.style.overflow = "";
    };
  }, [candidate, shown]);

  useEffect(() => () => window.clearTimeout(clearExit.current), []);

  function handleClose() {
    onClose();
    window.clearTimeout(clearExit.current);
    if (reducedMotion()) {
      setHeld(null);
      return;
    }
    clearExit.current = window.setTimeout(() => setHeld(null), DRAWER_MS);
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby="drawer-title"
      onClose={handleClose}
      onClick={(e) => {
        // A click on the dialog element itself is a click on the backdrop.
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
      className="candidate-drawer fixed inset-0 m-0 ml-auto h-dvh max-h-none w-full max-w-xl bg-zinc-50 p-0 text-zinc-900 shadow-2xl backdrop:bg-zinc-950/40 motion-reduce:transition-none dark:bg-zinc-950 dark:text-zinc-100 dark:backdrop:bg-black/60"
    >
      {shown && (
        <Body
          key={shown.id}
          c={shown}
          onClose={() => ref.current?.close()}
        />
      )}
    </dialog>
  );
}

function Body({ c, onClose }: { c: Candidate; onClose: () => void }) {
  const cited = citedEvidence(c);
  const socials = (
    [
      ["X", c.socials.x],
      ["GitHub", c.socials.github],
      ["Site", c.socials.site],
    ] as const
  ).filter(([, url]) => url);

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-start gap-4 border-b border-zinc-200 bg-white px-6 py-5 dark:border-zinc-800 dark:bg-zinc-950">
        <Avatar name={c.name} pfp={c.pfp} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 id="drawer-title" className="text-lg font-semibold">
              {c.name}
            </h2>
          </div>
          <p className="text-sm text-zinc-500">{c.handle}</p>
          <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300">{c.headline}</p>
        </div>
        <div className="text-right">
          <p className="text-3xl leading-tight font-semibold tabular-nums">{c.score ?? "–"}</p>
          <p className="text-[11px] text-zinc-500">
            {c.score === null ? "no measured evidence" : "match score"}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="-mt-1 -mr-2 rounded-md p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          <svg viewBox="0 0 20 20" className="size-5" aria-hidden>
            <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto px-6 py-6">
        <Section title="In short">
          <p className="text-sm leading-6">{c.tldr}</p>
          {c.badges.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {c.badges.map((b) => (
                <span key={b} className="rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] font-medium tracking-wide text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                  {b}
                </span>
              ))}
            </div>
          )}
        </Section>

        <Section title="Signals">
          <ul className="space-y-3">
            {SIGNAL_KEYS.map((k, i) => {
              const d = c.signalDetails[k];
              const covered = c.coverage[k];
              const value = Math.max(0, Math.min(100, c.sig[k]));
              return (
                <li key={k}>
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span>{SIGNALS[k].label}</span>
                    <span className="tabular-nums">{covered ? value : "Not measured"}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                    {covered && (
                      <div
                        className="h-full rounded-full bg-zinc-800 transition-[width] duration-500 motion-safe:animate-bar-fill motion-reduce:animate-none motion-reduce:transition-none dark:bg-zinc-200"
                        style={{ width: `${value}%`, animationDelay: `${i * 50}ms` }}
                      />
                    )}
                  </div>
                  <p className="mt-1 text-xs text-zinc-700 dark:text-zinc-300">
                    {d.observed === null
                      ? "No observed count"
                      : `${d.observed} ${d.unit} · full marks at ${d.cap}`}
                  </p>
                  <p className="text-xs text-zinc-500">{d.scope}</p>
                </li>
              );
            })}
          </ul>
        </Section>

        <Section title="Company check">
          <VerdictTag verdict={c.company.verdict} />
          <p className="mt-2 text-sm text-zinc-700 dark:text-zinc-300">
            {c.company.handle && <span className="font-medium">{c.company.handle}: </span>}
            {c.company.note}
          </p>
        </Section>

        <Section title="Timeline">
          {c.timeline.length === 0 ? (
            <Empty>No dated work found.</Empty>
          ) : (
            <ol className="space-y-3 border-l border-zinc-200 pl-4 dark:border-zinc-800">
              {c.timeline.map((t) => (
                <li key={t.id} className="relative">
                  <span className="absolute top-1.5 -left-[21px] size-2 rounded-full bg-zinc-400 dark:bg-zinc-600" />
                  <p className="text-xs text-zinc-500">
                    {formatDate(t.date)} · {t.src}
                  </p>
                  <p className="text-sm">{t.text}</p>
                </li>
              ))}
            </ol>
          )}
          {c.github && <p className="mt-3 text-xs text-zinc-500">GitHub: {c.github}</p>}
        </Section>

        <Section title={`Peer feedback (${c.vouches.n} ${c.vouches.n === 1 ? "person" : "people"})`}>
          <p className="mb-2 text-xs text-zinc-500">
            Replies from outside peers on their posts. This is not an endorsement.
            {c.vouches.replies.length > 0 &&
              c.vouches.n > c.vouches.replies.length &&
              ` Showing ${c.vouches.replies.length}.`}
          </p>
          {c.vouches.replies.length === 0 ? (
            <Empty>
              {c.vouches.n === 0 ? "No outside peers have replied to their work yet." : "No replies to show."}
            </Empty>
          ) : (
            <ul className="space-y-3">
              {c.vouches.replies.map((r) => (
                <li key={r.id} className="text-sm">
                  <p className="text-xs text-zinc-500">
                    {r.who}
                    {r.co && `, ${r.co}`} · on {r.on}
                  </p>
                  <p className="mt-0.5">“{r.text}”</p>
                </li>
              ))}
            </ul>
          )}
        </Section>

        {c.tweets.length > 0 && (
          <Section title="Standout posts">
            <ul className="space-y-3">
              {c.tweets.map((t) => (
                <li key={t.id} className="text-sm">
                  <p>{t.text}</p>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    {formatDate(t.date)}
                    {t.likes && ` · ${t.likes} ${t.likes === "1" ? "like" : "likes"}`}
                    {t.rts && ` · ${t.rts} ${t.rts === "1" ? "repost" : "reposts"}`}
                    {t.url && (
                      <>
                        {" · "}
                        <a href={t.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                          Open
                        </a>
                      </>
                    )}
                  </p>
                </li>
              ))}
            </ul>
          </Section>
        )}

        <Section title={`Evidence (${cited.length || Math.min(Object.keys(c.evidence).length, 6)})`}>
          <EvidenceList c={c} cited={cited} />
        </Section>

        <Section title="Reach out">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-zinc-500">
              Draft message · {c.copySource === "model" ? "written by AI" : "from a template"}. Nothing is sent from here.
            </p>
            <CopyButton text={c.dm} />
          </div>
          <p className="mt-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm leading-6 whitespace-pre-wrap dark:border-zinc-800 dark:bg-zinc-900">
            {c.dm}
          </p>
          {c.questions.length > 0 && (
            <>
              <p className="mt-4 text-xs font-medium text-zinc-500">Questions to ask</p>
              <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm">
                {c.questions.map((q) => (
                  <li key={q}>{q}</li>
                ))}
              </ol>
            </>
          )}
          {socials.length > 0 && (
            <p className="mt-4 flex flex-wrap gap-3 text-sm">
              {socials.map(([label, url]) => (
                <a key={label} href={url!} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                  {label}
                </a>
              ))}
            </p>
          )}
        </Section>
      </div>
    </div>
  );
}

/**
 * Evidence the receipt actually cites, in order: each signal's summary, then items behind the
 * summary, the draft, the questions, the timeline and the company check.
 * @param c candidate
 * @returns cited evidence items, unique and present in c.evidence
 */
function citedEvidence(c: Candidate): EvidenceItem[] {
  const ids = [
    ...SIGNAL_KEYS.flatMap((k) => c.signalRefs[k]),
    ...c.copyRefs.tldr,
    ...c.copyRefs.dm,
    ...c.copyRefs.questions.flat(),
    ...c.timeline.flatMap((t) => t.evidenceIds),
    ...c.company.evidenceIds,
  ];
  return [...new Set(ids)].map((id) => c.evidence[id]).filter((e): e is EvidenceItem => !!e);
}

/** Cited evidence first; the rest (often hundreds of raw posts) behind a toggle. */
function EvidenceList({ c, cited }: { c: Candidate; cited: EvidenceItem[] }) {
  const [showAll, setShowAll] = useState(false);
  const [present, setPresent] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const hideRest = useRef(0);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const all = Object.values(c.evidence);

  useEffect(() => () => window.clearTimeout(hideRest.current), []);

  if (all.length === 0) return <Empty>No evidence attached.</Empty>;

  const citedIds = new Set(cited.map((e) => e.id));
  const rest = all.filter((e) => !citedIds.has(e.id));
  const shown = cited.length > 0 ? cited : all.slice(0, 6);
  const hidden = cited.length > 0 ? rest : all.slice(6);

  function toggle() {
    window.clearTimeout(hideRest.current);
    if (showAll) {
      setExpanded(false);
      toggleRef.current?.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
      if (reducedMotion()) {
        setShowAll(false);
        setPresent(false);
        return;
      }
      hideRest.current = window.setTimeout(() => {
        setShowAll(false);
        setPresent(false);
      }, 280);
      return;
    }
    setShowAll(true);
    setPresent(true);
    setExpanded(true);
  }

  return (
    <>
      <ul className="space-y-3">
        {shown.map((e) => (
          <EvidenceRow key={e.id} e={e} />
        ))}
      </ul>
      {hidden.length > 0 && present && (
        <ul
          className={`mt-3 space-y-3 transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none ${
            expanded ? "translate-y-0 opacity-100" : "-translate-y-1 opacity-0"
          }`}
        >
          {hidden.map((e, i) => (
            <EvidenceRow
              key={e.id}
              e={e}
              className="motion-safe:animate-evidence-in motion-reduce:animate-none"
              style={{ animationDelay: `${Math.min(i, 7) * 30}ms` }}
            />
          ))}
        </ul>
      )}
      {hidden.length > 0 && (
        <button
          ref={toggleRef}
          type="button"
          onClick={toggle}
          className="mt-3 rounded-md border border-zinc-300 px-2.5 py-1 text-xs font-medium hover:border-zinc-500 dark:border-zinc-700 dark:hover:border-zinc-500"
        >
          {showAll ? "Show cited only" : `Show all ${all.length} items`}
        </button>
      )}
    </>
  );
}

function EvidenceRow({
  e,
  className,
  style,
}: {
  e: EvidenceItem;
  className?: string;
  style?: { animationDelay?: string };
}) {
  return (
    <li
      className={`rounded-lg border border-zinc-200 px-3 py-2 dark:border-zinc-800${className ? ` ${className}` : ""}`}
      style={style}
    >
      <p className="flex flex-wrap items-center gap-x-2 text-xs text-zinc-500">
        <span className="font-medium text-zinc-700 dark:text-zinc-300">{e.source}</span>
        <span>
          {!e.at && e.window ? `${formatDate(e.window.from)} – ${formatDate(e.window.until)}` : formatDate(e.at)}
        </span>
        {e.provenance === "retrieved" && <span>retrieved</span>}
        {e.kind === "aggregate" && (
          <span>
            based on {e.sourceIds.length} {e.sourceIds.length === 1 ? "source" : "sources"}
          </span>
        )}
      </p>
      <blockquote className="mt-1 text-sm">“{e.excerpt}”</blockquote>
      {e.claim !== e.excerpt && <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">Claim: {e.claim}</p>}
      <p className="mt-1 text-xs">
        {e.url ? (
          <a href={e.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
            View source
          </a>
        ) : (
          <span className="text-zinc-500">No public link</span>
        )}
      </p>
    </li>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
      <h3 className="mb-2 text-xs font-medium tracking-wide text-zinc-500 uppercase">{title}</h3>
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-zinc-500">{children}</p>;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          // Clipboard can be blocked; the text stays selectable below.
        }
      }}
      className="shrink-0 rounded-md border border-zinc-300 px-2.5 py-1 text-xs font-medium hover:border-zinc-500 dark:border-zinc-700 dark:hover:border-zinc-500"
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}
