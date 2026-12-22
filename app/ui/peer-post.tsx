import type { EvidenceItem, PeerReply } from "@/lib/receipts/types";
import { PEER_KINDS, formatDate } from "./copy";

type Props = {
  reply: PeerReply;
  /** The reply's own evidence item: where and when it was posted, and its link when public. */
  proof: EvidenceItem | undefined;
};

/**
 * One peer reply, laid out like the post it came from. We render it ourselves instead of using
 * X's embed script, which would load third-party cookies and need a Privacy Policy update.
 */
export function PeerPost({ reply: r, proof }: Props) {
  const source = proof?.source ?? "X";
  return (
    <article className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
      <header className="flex items-start gap-2.5">
        <span
          aria-hidden
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-xs font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
        >
          {r.who.trim().charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-5 font-medium">{r.who}</p>
          {r.co && <p className="text-xs text-zinc-500">{r.co}</p>}
        </div>
        <span className="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
          {PEER_KINDS[r.kind].label}
        </span>
      </header>
      <p className="mt-2 line-clamp-2 text-xs text-zinc-500">Replying to “{r.on}”</p>
      <p className="mt-1 text-sm leading-6">{r.text}</p>
      <footer className="mt-2 flex flex-wrap items-center gap-x-1.5 text-xs text-zinc-500">
        <span>{source}</span>
        <span aria-hidden>·</span>
        <span>{formatDate(proof?.at ?? null)}</span>
        <span aria-hidden>·</span>
        {proof?.url ? (
          <a
            href={proof.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`View this reply on ${source}`}
            className="font-medium text-zinc-700 underline underline-offset-2 dark:text-zinc-300"
          >
            View on {source}
          </a>
        ) : (
          <span>No public link</span>
        )}
      </footer>
    </article>
  );
}
