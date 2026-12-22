"use client";

import { useState } from "react";

type State = "idle" | "pending" | "unsubscribed" | "not_found" | "error";

/** Confirm stopping one alert. A button press, not the page load, does it, so link previews can't. */
export function UnsubscribeForm({ token }: { token: string }) {
  const [state, setState] = useState<State>("idle");

  if (!token)
    return (
      <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-400">
        This link is missing its code. Reply STOP to any alert text to stop them all.
      </p>
    );

  async function stop() {
    setState("pending");
    try {
      const res = await fetch("/api/alerts/unsubscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = (await res.json().catch(() => null)) as { status?: string } | null;
      setState(res.ok && data?.status === "not_found" ? "not_found" : res.ok ? "unsubscribed" : "error");
    } catch {
      setState("error");
    }
  }

  return (
    <div className="mt-4 space-y-4 text-sm" aria-live="polite">
      {state === "unsubscribed" ? (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
          Done. You won&apos;t get alerts for this search anymore, and your number was deleted with it.
        </p>
      ) : state === "not_found" ? (
        <p className="rounded-lg bg-zinc-100 px-3 py-2 text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
          These alerts are already off.
        </p>
      ) : (
        <>
          <p className="text-zinc-600 dark:text-zinc-400">
            Stop iMessage alerts for this one search. To stop every alert from us, reply STOP to any of our texts.
          </p>
          <button
            type="button"
            onClick={stop}
            disabled={state === "pending"}
            className="flex h-10 w-full items-center justify-center rounded-lg bg-zinc-900 px-4 font-medium text-white transition-colors hover:bg-zinc-700 disabled:cursor-wait disabled:opacity-60 motion-reduce:transition-none dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            {state === "pending" ? "Stopping…" : "Stop these alerts"}
          </button>
          {state === "error" && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-red-800 dark:bg-red-950 dark:text-red-300">
              That didn&apos;t work. Try again, or reply STOP to any alert text.
            </p>
          )}
        </>
      )}
    </div>
  );
}
