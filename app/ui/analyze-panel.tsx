import { useId, useState } from "react";

type Props = {
  pending: boolean;
  /** Called with the trimmed profile text when the founder presses Check. */
  onAnalyze: (profile: string) => void;
};

/** Paste one specific person to see how their public work fits the current search. */
export function AnalyzePanel({ pending, onAnalyze }: Props) {
  const id = useId();
  const [profile, setProfile] = useState("");
  const value = profile.trim();

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950"
    >
      <h2 id={`${id}-title`} className="text-sm font-medium">
        Check one person
      </h2>
      <p id={`${id}-hint`} className="mt-1 text-xs text-zinc-500">
        Paste their GitHub, personal site or full name to see how their public work fits this search.
      </p>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (value && !pending) onAnalyze(value);
        }}
      >
        <label htmlFor={`${id}-input`} className="sr-only">
          Profile link or full name
        </label>
        <input
          id={`${id}-input`}
          type="text"
          value={profile}
          maxLength={300}
          autoComplete="off"
          spellCheck={false}
          aria-describedby={`${id}-hint`}
          placeholder="github.com/name or a full name"
          onChange={(e) => setProfile(e.target.value)}
          className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-sm placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:placeholder:text-zinc-500 dark:focus:border-zinc-300"
        />
        <button
          type="submit"
          disabled={!value || pending}
          className="shrink-0 rounded-lg bg-zinc-900 px-4 text-sm font-medium text-white transition-colors hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
        >
          {pending ? "Checking…" : "Check"}
        </button>
      </form>
    </section>
  );
}
