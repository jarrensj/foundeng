import { norm } from "@/lib/receipts/rank";
import { SIGNAL_KEYS } from "@/lib/receipts/types";
import type { Candidate, Coverage, Signals } from "@/lib/receipts/types";
import { useState } from "react";
import type { DrawerSection } from "./candidate-drawer";
import { SIGNALS, VERDICTS } from "./copy";
import { useTweenedNumber } from "./motion";
import { PixelAvatar } from "./pixel-avatar";

type Props = {
  candidate: Candidate;
  /** Rank in the results list. Leave out for a card shown on its own, like a checked profile. */
  position?: number;
  shortlisted?: boolean;
  /** Opens the drawer; "peers" opens it scrolled to the peer replies. */
  onOpen: (section?: DrawerSection) => void;
  onToggleShortlist?: () => void;
};

export function CandidateCard({
  candidate: c,
  position,
  shortlisted,
  onOpen,
  onToggleShortlist,
}: Props) {
  // Same normalisation as the backend, so "local first" highlights a "local-first" chip.
  const shared = new Set(c.overlap.map(norm));
  return (
    <article className="group relative rounded-xl border border-zinc-200 bg-white p-5 transition hover:border-zinc-400 hover:shadow-sm has-[h3_button:focus-visible]:outline-2 has-[h3_button:focus-visible]:outline-offset-2 has-[h3_button:focus-visible]:outline-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-zinc-600 dark:has-[h3_button:focus-visible]:outline-zinc-100">
      <div className="flex items-start gap-4">
        <Avatar seed={c.id} pfp={c.pfp} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="font-semibold">
              {/* The ::after overlay stretches this button over the card, so the whole card opens the drawer. */}
              <button
                type="button"
                onClick={() => onOpen()}
                aria-haspopup="dialog"
                className="text-left after:absolute after:inset-0 after:rounded-xl focus:outline-none"
              >
                {c.name}
              </button>
            </h3>
            <span className="text-sm text-zinc-500">{c.handle}</span>
          </div>
          <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">{c.headline}</p>
        </div>
        {/* Sits above the card overlay so starring does not open the drawer. */}
        {onToggleShortlist && (
          <ShortlistToggle name={c.name} pressed={shortlisted ?? false} onToggle={onToggleShortlist} />
        )}
        <Score score={c.score} position={position} />
      </div>

      <p className="mt-4 text-sm leading-6">{c.tldr}</p>

      <SignalBars sig={c.sig} coverage={c.coverage} position={position} />

      <div className="mt-4 flex flex-wrap items-center gap-1.5">
        {c.topics.map((t) => (
          <span
            key={t}
            className={
              shared.has(norm(t))
                ? "rounded-md bg-zinc-900 px-2 py-0.5 text-xs text-white dark:bg-zinc-100 dark:text-zinc-900"
                : "rounded-md bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
            }
          >
            {t}
          </span>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-3 text-xs text-zinc-500 dark:border-zinc-800/70">
        <div className="flex flex-wrap items-center gap-2">
          <VerdictTag verdict={c.company.verdict} />
          {c.vouches.n === 0 && c.vouches.praise.length === 0 ? (
            <span>No peer replies</span>
          ) : (
            // Sits above the card-wide click overlay, and opens the drawer at the replies.
            <button
              type="button"
              onClick={() => onOpen("peers")}
              aria-haspopup="dialog"
              className="relative z-10 rounded underline-offset-2 hover:text-zinc-900 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 dark:hover:text-zinc-100 dark:focus-visible:outline-zinc-100"
            >
              {peerSummary(c.vouches.n, c.vouches.praise.length)}
            </button>
          )}
        </div>
        <span
          aria-hidden
          className="inline-block font-medium text-zinc-700 transition-transform group-hover:translate-x-0.5 motion-reduce:translate-none motion-reduce:group-hover:translate-none motion-reduce:transition-none group-hover:text-zinc-900 dark:text-zinc-300 dark:group-hover:text-zinc-50"
        >
          View receipts →
        </span>
      </div>
    </article>
  );
}

/** "2 peers replied · 2 praised". Praise is listed apart because it never counts toward n. */
function peerSummary(n: number, praise: number) {
  const parts = [];
  if (n > 0) parts.push(`${n} ${n === 1 ? "peer" : "peers"} replied`);
  if (praise > 0) parts.push(`${praise} praised`);
  return parts.join(" · ");
}

function SignalBars({ sig, coverage, position = 1 }: { sig: Signals; coverage: Coverage; position?: number }) {
  // Bars fill in top card first. Fixed at mount so re-ranking doesn't change a finished delay.
  const [stagger] = useState(() => (position - 1) * 60);
  return (
    <div className="mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-2">
      {SIGNAL_KEYS.map((k, i) => {
        const covered = coverage[k];
        const value = Math.max(0, Math.min(100, sig[k]));
        return (
          <div key={k} className="grid grid-cols-[8.5rem_1fr_2rem] items-center gap-2 text-xs">
            <span className="truncate text-zinc-500">{SIGNALS[k].label}</span>
            {covered ? (
              <span className="h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                <span
                  className="block h-full rounded-full bg-zinc-800 transition-[width] duration-500 motion-safe:animate-bar-fill dark:bg-zinc-200"
                  style={{ width: `${value}%`, animationDelay: `${stagger + i * 50}ms` }}
                  // Re-ranking moves cards in the DOM, which restarts CSS animations. Fill once only.
                  onAnimationEnd={(e) => {
                    e.currentTarget.style.animationName = "none";
                  }}
                />
              </span>
            ) : (
              <span className="h-1.5 rounded-full border border-dashed border-zinc-300 dark:border-zinc-700" />
            )}
            <span className="text-right text-zinc-700 tabular-nums dark:text-zinc-300">
              {covered ? value : "n/a"}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function Score({ score, position }: { score: number | null; position?: number }) {
  // Counts to the new score when a weight change moves it.
  const shown = useTweenedNumber(score ?? 0);
  return (
    <div className="shrink-0 text-right">
      {position !== undefined && <p className="text-xs text-zinc-500 tabular-nums">#{position}</p>}
      <p className="text-3xl leading-tight font-semibold tracking-tight tabular-nums">{score === null ? "–" : shown}</p>
      <p className="text-[11px] text-zinc-500">
        {score === null ? "no measured evidence" : "match score"}
      </p>
    </div>
  );
}

/**
 * Their photo when there is one, otherwise a pixel avatar generated from their id.
 * A photo that fails to load falls back to the pixel avatar too.
 */
export function Avatar({
  seed,
  pfp,
  size = "md",
}: {
  /** A stable id for the person, so they keep the same avatar everywhere. */
  seed: string;
  pfp: string | null;
  size?: "md" | "lg";
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const box = size === "lg" ? "size-12" : "size-10";
  if (pfp && failed !== pfp)
    return (
      // Avatars come from arbitrary hosts, so next/image remote patterns don't fit.
      // eslint-disable-next-line @next/next/no-img-element
      <img src={pfp} alt="" onError={() => setFailed(pfp)} className={`${box} shrink-0 rounded-full object-cover`} />
    );
  return <PixelAvatar seed={seed} className={box} />;
}

export function VerdictTag({ verdict }: { verdict: Candidate["company"]["verdict"] }) {
  const v = VERDICTS[verdict];
  return (
    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${v.className}`}>
      {v.label}
    </span>
  );
}

const STAR_PATH =
  "M12 2.6 14.7 8.7l6.6.6-5 4.4 1.5 6.5L12 16.8 6.2 20.2l1.5-6.5-5-4.4 6.6-.6L12 2.6Z";

/** Accessible star toggle used on the card and in the drawer header. */
export function ShortlistToggle({
  name,
  pressed,
  onToggle,
}: {
  name: string;
  pressed: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={pressed ? `Remove ${name} from shortlist` : `Shortlist ${name}`}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle();
      }}
      onPointerDown={(e) => e.stopPropagation()}
      className="shortlist-toggle relative z-10 -mt-0.5 inline-flex size-10 items-center justify-center rounded-md text-zinc-400 transition-[color,background-color,transform] duration-150 hover:bg-zinc-100 hover:text-zinc-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 aria-pressed:text-zinc-900 motion-reduce:transition-none motion-reduce:active:scale-100 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 dark:focus-visible:outline-zinc-100 dark:aria-pressed:text-zinc-50"
    >
      <svg viewBox="0 0 24 24" className="shortlist-star size-5" aria-hidden>
        <path
          className="shortlist-star-outline"
          d={STAR_PATH}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          className="shortlist-star-fill motion-reduce:animate-none motion-reduce:transition-none"
          d={STAR_PATH}
          fill="currentColor"
        />
      </svg>
    </button>
  );
}
