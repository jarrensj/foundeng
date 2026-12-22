import { useEffect, useId, useRef, useState } from "react";
import { PRESETS } from "@/lib/receipts/rank";
import { SIGNAL_KEYS } from "@/lib/receipts/types";
import type { Weights } from "@/lib/receipts/types";
import { PRESET_LABELS, SIGNALS } from "./copy";
import { tween } from "./motion";

type Props = {
  weights: Weights;
  onChange: (weights: Weights) => void;
};

/** Presets and one slider per signal. Changes re-rank locally, with no API call. */
export function WeightsPanel({ weights, onChange }: Props) {
  const baseId = useId();
  const allZero = SIGNAL_KEYS.every((k) => weights[k] === 0);
  const presets = Object.keys(PRESETS) as (keyof typeof PRESETS)[];
  const stopGlide = useRef<(() => void) | null>(null);
  const [gliding, setGliding] = useState(false);
  useEffect(() => () => stopGlide.current?.(), []);

  /** Slides every slider to the preset instead of snapping, so the cards re-rank as it goes. */
  function glideTo(target: Weights) {
    stopGlide.current?.();
    const from = weights;
    setGliding(true);
    stopGlide.current = tween(350, (p) => {
      if (p < 1) {
        const at = (k: keyof Weights) => from[k] + (target[k] - from[k]) * p;
        onChange(Object.fromEntries(SIGNAL_KEYS.map((k) => [k, at(k)])) as Weights);
        return;
      }
      onChange({ ...target });
      setGliding(false);
      stopGlide.current = null;
    });
  }

  function setWeight(k: keyof Weights, value: number) {
    // Grabbing a slider mid-glide stops the glide where it is. Snap every weight back to the
    // slider's step so each thumb and its number agree.
    stopGlide.current?.();
    stopGlide.current = null;
    setGliding(false);
    const next = { ...weights, [k]: value };
    onChange(Object.fromEntries(SIGNAL_KEYS.map((s) => [s, Math.round(next[s] / 5) * 5])) as Weights);
  }

  return (
    <section
      aria-labelledby={`${baseId}-title`}
      className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950"
    >
      <h2 id={`${baseId}-title`} className="text-sm font-medium">
        What matters most
      </h2>
      <p className="mt-1 text-xs text-zinc-500">
        Results re-rank as you move these. No new search needed.
      </p>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {presets.map((name) => {
          const active = SIGNAL_KEYS.every((k) => weights[k] === PRESETS[name][k]);
          return (
            <button
              key={name}
              type="button"
              aria-pressed={active}
              onClick={() => glideTo(PRESETS[name])}
              className="rounded-md border border-zinc-300 px-2.5 py-1 text-xs font-medium text-zinc-700 transition-[transform,color,background-color,border-color] duration-150 ease-out hover:border-zinc-500 active:scale-[0.97] motion-reduce:transition-none motion-reduce:transform-none motion-reduce:active:scale-100 aria-pressed:border-zinc-900 aria-pressed:bg-zinc-900 aria-pressed:text-white dark:border-zinc-700 dark:text-zinc-300 dark:aria-pressed:border-zinc-100 dark:aria-pressed:bg-zinc-100 dark:aria-pressed:text-zinc-900"
            >
              {PRESET_LABELS[name]}
            </button>
          );
        })}
      </div>

      <div className="mt-4 space-y-4">
        {SIGNAL_KEYS.map((k) => {
          const id = `${baseId}-${k}`;
          return (
            <div key={k}>
              <div className="flex items-baseline justify-between gap-2">
                <label htmlFor={id} className="text-sm">
                  {SIGNALS[k].label}
                </label>
                <output htmlFor={id} className="text-sm text-zinc-500 tabular-nums">
                  {Math.round(weights[k])}
                </output>
              </div>
              <input
                id={id}
                type="range"
                min={0}
                max={100}
                // Fractional values mid-glide would snap to 5s and stutter.
                step={gliding ? "any" : 5}
                value={weights[k]}
                aria-describedby={`${id}-hint`}
                onChange={(e) => setWeight(k, Number(e.target.value))}
                className="mt-1 w-full accent-zinc-900 dark:accent-zinc-100"
              />
              <p id={`${id}-hint`} className="text-xs text-zinc-500">
                {SIGNALS[k].hint}
              </p>
            </div>
          );
        })}
      </div>
      {allZero && (
        <p className="mt-4 text-xs text-amber-700 dark:text-amber-400">
          Every weight is zero, so scores fall back to Balanced.
        </p>
      )}
    </section>
  );
}
