import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { norm } from "@/lib/receipts/rank";
import type { Role } from "@/lib/receipts/types";
import { ROLES } from "./copy";
import type { Query } from "./matcher";

const MAX_INTENT = 500;
const MAX_INTERESTS = 6;
const MAX_INTEREST_LENGTH = 64;
const ROLE_OPTIONS: { value: Role; label: string }[] = [
  { value: "eng", label: ROLES.eng },
  { value: "gtm", label: ROLES.gtm },
];

type Props = {
  query: Query;
  onQueryChange: (query: Query) => void;
  suggestions: string[];
  pending: boolean;
  succeeded: boolean;
  dirty: boolean;
  onSubmit: () => void;
};

/** The fields that need a server round trip: role, what you're building, topics. */
export function SearchPanel({
  query,
  onQueryChange,
  suggestions,
  pending,
  succeeded,
  dirty,
  onSubmit,
}: Props) {
  const intentId = useId();
  const set = (patch: Partial<Query>) => onQueryChange({ ...query, ...patch });

  return (
    <form
      className="space-y-5 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <Segmented<Role>
        legend="Hiring for"
        value={query.role}
        options={ROLE_OPTIONS}
        onChange={(role) => set({ role })}
      />

      <div>
        <label htmlFor={intentId} className="text-sm font-medium">
          What are you building?
        </label>
        <textarea
          id={intentId}
          rows={4}
          maxLength={MAX_INTENT}
          value={query.intent}
          onChange={(e) => set({ intent: e.target.value })}
          placeholder="A local-first dev tool. We need someone who has shipped sync and distributed systems."
          className="mt-1.5 block w-full resize-y rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-sm placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:placeholder:text-zinc-500 dark:focus:border-zinc-300"
        />
        <p className="mt-1 text-right text-xs text-zinc-500 tabular-nums">
          {query.intent.length}/{MAX_INTENT}
        </p>
      </div>

      <Interests
        values={query.interests}
        onChange={(interests) => set({ interests })}
        suggestions={suggestions}
      />

      <button
        type="submit"
        disabled={pending}
        aria-busy={pending}
        className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-zinc-900 px-4 text-sm font-medium text-white transition-colors hover:bg-zinc-700 disabled:cursor-wait disabled:opacity-60 motion-reduce:transition-none dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
      >
        {pending ? (
          <>
            <Spinner />
            Searching…
          </>
        ) : succeeded ? (
          <>
            <CheckIcon />
            Updated
          </>
        ) : dirty ? (
          "Update matches"
        ) : (
          "Find matches"
        )}
      </button>
      <span className="sr-only" aria-live="polite">
        {pending ? "Searching" : succeeded ? "Matches updated" : ""}
      </span>
    </form>
  );
}

function Interests({
  values,
  onChange,
  suggestions,
}: {
  values: string[];
  onChange: (values: string[]) => void;
  suggestions: string[];
}) {
  const inputId = useId();
  const [draft, setDraft] = useState("");
  const full = values.length >= MAX_INTERESTS;
  // Topics match the way the backend matches them: "local first" and "local-first" are one topic.
  const has = (t: string) => values.some((v) => norm(v) === norm(t));
  const open = suggestions.filter((t) => !has(t));

  function add(raw: string) {
    const t = raw.trim().slice(0, MAX_INTEREST_LENGTH);
    if (t && !full && !has(t)) onChange([...values, t]);
    setDraft("");
  }

  return (
    <div>
      <label htmlFor={inputId} className="text-sm font-medium">
        Topics
      </label>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 rounded-lg border border-zinc-300 px-2 py-1.5 focus-within:border-zinc-900 dark:border-zinc-700 dark:focus-within:border-zinc-300">
        {values.map((v) => (
          <span
            key={v}
            className="inline-flex items-center gap-1 rounded-md bg-zinc-100 py-0.5 pr-1 pl-2 text-xs dark:bg-zinc-800"
          >
            {v}
            <button
              type="button"
              onClick={() => onChange(values.filter((x) => x !== v))}
              aria-label={`Remove ${v}`}
              className="rounded px-1 text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900 dark:hover:bg-zinc-700 dark:hover:text-zinc-100"
            >
              ×
            </button>
          </span>
        ))}
        <input
          id={inputId}
          value={draft}
          maxLength={MAX_INTEREST_LENGTH}
          disabled={full}
          onChange={(e) => {
            const v = e.target.value;
            if (v.endsWith(",")) add(v.slice(0, -1));
            else setDraft(v);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add(draft);
            } else if (e.key === "Backspace" && !draft && values.length) {
              onChange(values.slice(0, -1));
            }
          }}
          onBlur={() => draft && add(draft)}
          placeholder={full ? "Up to 6 topics" : values.length ? "" : "Type a topic, press Enter"}
          className="min-w-24 flex-1 bg-transparent py-0.5 text-sm placeholder:text-zinc-400 focus:outline-none disabled:cursor-not-allowed dark:placeholder:text-zinc-500"
        />
      </div>
      {open.length > 0 && !full && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-zinc-500">Try:</span>
          {open.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => add(t)}
              className="rounded-md border border-dashed border-zinc-300 px-2 py-0.5 text-xs text-zinc-600 hover:border-zinc-500 hover:text-zinc-900 dark:border-zinc-700 dark:text-zinc-400 dark:hover:border-zinc-500 dark:hover:text-zinc-100"
            >
              + {t}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Segmented<T extends string>({
  legend,
  value,
  options,
  onChange,
}: {
  legend: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const trayRef = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [animatePill, setAnimatePill] = useState(false);

  useLayoutEffect(() => {
    const tray = trayRef.current;
    if (!tray) return;

    const measure = () => {
      const active = tray.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (!active) return;
      const trayBox = tray.getBoundingClientRect();
      const activeBox = active.getBoundingClientRect();
      const next = {
        x: activeBox.left - trayBox.left,
        y: activeBox.top - trayBox.top,
        w: activeBox.width,
        h: activeBox.height,
      };
      setPill((prev) =>
        prev && prev.x === next.x && prev.y === next.y && prev.w === next.w && prev.h === next.h
          ? prev
          : next,
      );
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(tray);
    tray.querySelectorAll("button").forEach((button) => observer.observe(button));
    return () => observer.disconnect();
  }, [value]);

  useEffect(() => {
    if (!pill || animatePill) return;
    const frame = requestAnimationFrame(() => setAnimatePill(true));
    return () => cancelAnimationFrame(frame);
  }, [pill, animatePill]);

  return (
    <fieldset>
      <legend className="text-sm font-medium">{legend}</legend>
      <div
        ref={trayRef}
        className="relative mt-1.5 grid auto-cols-fr grid-flow-col gap-1 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-900"
      >
        {pill && (
          <span
            aria-hidden
            className={`pointer-events-none absolute top-0 left-0 rounded-md bg-white shadow-xs dark:bg-zinc-700 ${
              animatePill
                ? "transition-[transform,width,height] duration-300 ease-[cubic-bezier(0.22,1.2,0.36,1)] motion-reduce:transition-none"
                : ""
            }`}
            style={{
              width: pill.w,
              height: pill.h,
              transform: `translate(${pill.x}px, ${pill.y}px)`,
            }}
          />
        )}
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={o.value === value}
            onClick={() => onChange(o.value)}
            className={`relative z-10 rounded-md px-3 py-1.5 text-sm text-zinc-600 transition-colors hover:text-zinc-900 aria-pressed:font-medium aria-pressed:text-zinc-900 motion-reduce:transition-none dark:text-zinc-400 dark:hover:text-zinc-100 dark:aria-pressed:text-zinc-50 ${
              pill
                ? ""
                : "aria-pressed:bg-white aria-pressed:shadow-xs dark:aria-pressed:bg-zinc-700"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Spinner() {
  return (
    <svg
      viewBox="0 0 20 20"
      className="size-4 motion-safe:animate-spin motion-reduce:animate-none"
      aria-hidden
    >
      <circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" strokeWidth="2" opacity="0.25" />
      <path
        d="M17 10a7 7 0 0 0-7-7"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 20 20" className="size-4" aria-hidden>
      <path
        d="M4.5 10.5 8 14l7.5-8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
