import { useRouterState } from "@tanstack/react-router";
import { type RefObject, useEffect, useRef, useState } from "react";

const STEP = 60;
/** How far the end can be when more are drawn. */
const MARGIN = "1500px";

/** How many were drawn in each visited page, so that going back finds the same place. */
const drawn = new Map<string, number>();

/** Draws a long list little by little, as its end comes closer. `end` goes after what is drawn. */
export function useGrowing(total: number): { shown: number; end: RefObject<HTMLDivElement | null> } {
  const key = useRouterState({ select: ({ location }) => location.state.__TSR_key ?? location.href });
  const [counts, setCount] = useState({ key, count: drawn.get(key) ?? STEP });
  const count = counts.key === key ? counts.count : (drawn.get(key) ?? STEP);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (count >= total || !end.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        drawn.set(key, count + STEP);
        setCount({ key, count: count + STEP });
      },
      { rootMargin: MARGIN },
    );
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [count, total, key]);
  return { shown: count, end };
}
