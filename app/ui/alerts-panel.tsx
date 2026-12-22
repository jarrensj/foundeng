import { useId, useState } from "react";
import { CONSENT_TEXT } from "@/lib/alerts/consent";
import { ALERT_ERRORS } from "./copy";
import type { Query } from "./matcher";

type Props = {
  /** The search on screen. Alerts follow this search. */
  query: Query;
};

type State =
  | { kind: "idle" }
  | { kind: "pending" }
  | { kind: "done"; already: boolean; phone: string }
  | { kind: "error"; message: string };

/** Sign up to get an iMessage when new real people match the search on screen. */
export function AlertsPanel({ query }: Props) {
  const id = useId();
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<State>({ kind: "idle" });
  const hasSearch = query.intent.trim() !== "" || query.interests.length > 0;
  const canSubmit = hasSearch && consent && phone.trim() !== "" && state.kind !== "pending";

  async function submit() {
    setState({ kind: "pending" });
    try {
      const res = await fetch("/api/alerts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ phone, ...query, consent }),
      });
      const data = (await res.json().catch(() => null)) as {
        status?: string;
        error?: { code?: string };
      } | null;
      if (res.ok) {
        setState({ kind: "done", already: data?.status === "already_subscribed", phone: phone.trim() });
        return;
      }
      const code = data?.error?.code;
      // A bare 404 means this server has no alerts route.
      const key = code && code in ALERT_ERRORS ? (code as keyof typeof ALERT_ERRORS) : res.status === 404 ? "ALERTS_UNAVAILABLE" : "INTERNAL_ERROR";
      setState({ kind: "error", message: ALERT_ERRORS[key] });
    } catch {
      setState({ kind: "error", message: ALERT_ERRORS.NETWORK });
    }
  }

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950"
    >
      <h2 id={`${id}-title`} className="text-sm font-medium">
        Text me new matches
      </h2>
      <p className="mt-1 text-xs text-zinc-500">
        Get an iMessage when new real people match this search, at most once a day.
      </p>

      {state.kind === "done" ? (
        <div aria-live="polite" className="mt-3 space-y-2 text-sm">
          <p className="rounded-lg bg-emerald-50 px-3 py-2 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
            {state.already
              ? `${state.phone} already gets alerts for this search.`
              : `You're set. We texted ${state.phone} to confirm.`}
          </p>
          <button
            type="button"
            onClick={() => setState({ kind: "idle" })}
            className="text-xs text-zinc-500 underline-offset-2 hover:text-zinc-900 hover:underline dark:hover:text-zinc-100"
          >
            Set up another
          </button>
        </div>
      ) : (
        <form
          className="mt-3 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (canSubmit) void submit();
          }}
        >
          <div>
            <label htmlFor={`${id}-phone`} className="sr-only">
              Phone number
            </label>
            <input
              id={`${id}-phone`}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={32}
              value={phone}
              placeholder="(555) 555-0123"
              onChange={(e) => setPhone(e.target.value)}
              className="block w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-sm placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:placeholder:text-zinc-500 dark:focus:border-zinc-300"
            />
          </div>
          <label className="flex items-start gap-2 text-xs text-zinc-600 dark:text-zinc-400">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5 size-3.5 shrink-0 accent-zinc-900 dark:accent-zinc-100"
            />
            <span>{CONSENT_TEXT}</span>
          </label>
          <button
            type="submit"
            disabled={!canSubmit}
            className="flex h-10 w-full items-center justify-center rounded-lg bg-zinc-900 px-4 text-sm font-medium text-white transition-colors hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            {state.kind === "pending" ? "Saving…" : "Text me new matches"}
          </button>
          <div aria-live="polite">
            {!hasSearch && (
              <p className="text-xs text-zinc-500">Describe what you&apos;re building or add a topic first.</p>
            )}
            {state.kind === "error" && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950 dark:text-red-300">
                {state.message}
              </p>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
