import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";

/** One curve for everything that moves, so cards, scores and sliders settle together. */
const EASE = "cubic-bezier(0.2, 0, 0, 1)";
const easeOut = (t: number) => 1 - (1 - t) ** 3;

function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Calls `onFrame` with eased progress from 0 to 1 once per frame. With reduced motion it jumps
 * straight to 1 on the next frame.
 * @param ms how long the tween runs
 * @param onFrame called with eased progress; the last call is always 1
 * @returns a function that stops the tween where it is
 */
export function tween(ms: number, onFrame: (progress: number) => void): () => void {
  const duration = reducedMotion() ? 0 : ms;
  let start: number | undefined;
  let raf = requestAnimationFrame(function step(now) {
    start ??= now;
    const t = duration === 0 ? 1 : Math.min(1, (now - start) / duration);
    onFrame(easeOut(t));
    if (t < 1) raf = requestAnimationFrame(step);
  });
  return () => cancelAnimationFrame(raf);
}

/**
 * Follows `target` smoothly instead of jumping to it.
 * @param target the number to show
 * @param ms how long each change takes
 * @returns the number to render, rounded
 */
export function useTweenedNumber(target: number, ms = 400): number {
  const [shown, setShown] = useState(target);
  const current = useRef(target);
  useEffect(() => {
    const from = current.current;
    if (from === target) return;
    // Cancelled when target changes again, so the next tween starts from wherever this one got to.
    return tween(ms, (p) => {
      current.current = from + (target - from) * p;
      setShown(current.current);
    });
  }, [target, ms]);
  return Math.round(shown);
}

/**
 * Slides list items from where they were to where they are now (FLIP) when the order changes,
 * and fades in items that weren't there before. Each child needs a `data-key`, and the list
 * must be positioned so offsetTop is measured from it.
 * @param ref the list element
 * @param order changes whenever the items or their order do
 */
export function useFlipList(ref: RefObject<HTMLElement | null>, order: unknown) {
  const tops = useRef<Map<string, number> | null>(null);
  useLayoutEffect(() => {
    const list = ref.current;
    if (!list) return;
    const prev = tops.current;
    // Read every position before starting any animation, so the browser lays out once.
    const items = Array.from(list.children as HTMLCollectionOf<HTMLElement>).map((el) => ({
      el,
      top: el.offsetTop,
      before: prev?.get(el.dataset.key ?? ""),
      shift: translateY(el),
    }));
    tops.current = new Map(items.map(({ el, top }) => [el.dataset.key ?? "", top]));
    // First render (including hydration) has nothing to move from.
    if (!prev || reducedMotion()) return;

    let entering = 0;
    for (const { el, top, before, shift } of items) {
      if (before === undefined) {
        el.animate(
          [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }],
          { duration: 300, delay: entering++ * 40, easing: EASE, fill: "backwards" },
        );
        continue;
      }
      // Same slot as last time: any slide already running is still heading to the right place.
      if (before === top) continue;
      // `shift` is how far a slide still in flight has the item from its old slot, so an
      // interrupted move carries on from where the card is on screen, not from its old slot.
      const delta = before + shift - top;
      for (const a of el.getAnimations()) a.cancel();
      if (Math.abs(delta) < 1) continue;
      el.animate([{ transform: `translateY(${delta}px)` }, { transform: "none" }], {
        duration: 450,
        easing: EASE,
      });
    }
  }, [ref, order]);
}

function translateY(el: HTMLElement) {
  const t = getComputedStyle(el).transform;
  return t === "none" ? 0 : new DOMMatrixReadOnly(t).m42;
}
