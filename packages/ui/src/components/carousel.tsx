import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { IconButton } from "./button.tsx";
import styles from "./carousel.module.css";

const SETTLE_MS = 150;

/**
 * One item at a time, with the browser's own scrolling. Under it, thin lines tell the place between two
 * arrows; on phones the finger does the work of the arrows.
 */
export function Carousel({
  label,
  items,
  labels,
  auto,
}: {
  label: string;
  items: { id: string; name: string; content: ReactNode }[];
  labels: {
    /** What this is and what each part is, for screen readers. */
    carousel: string;
    slide: string;
    place: (number: number, total: number) => string;
    previous: string;
    next: string;
  };
  /** Goes on by itself until someone touches it. */
  auto?: { everyMs: number; pause: string; play: string } | undefined;
}) {
  const track = useRef<HTMLDivElement>(null);
  /** Where a press is taking it, so that quick presses add up. */
  const target = useRef<number | null>(null);
  const [current, setCurrent] = useState(0);
  const [announced, setAnnounced] = useState("");
  const total = items.length;
  const { place } = labels;
  const section = useRef<HTMLElement>(null);
  const [isMoving, setMoving] = useState(auto !== undefined);
  const everyMs = isMoving && total > 1 ? auto?.everyMs : undefined;
  /** What moves by itself is not announced: it would talk over whatever is being read. */
  const isQuiet = useRef(false);

  const indexInView = useCallback(() => {
    const element = track.current;
    if (!element || element.clientWidth === 0) return 0;
    return Math.min(total - 1, Math.round(Math.abs(element.scrollLeft) / element.clientWidth));
  }, [total]);

  useEffect(() => {
    const element = track.current;
    if (!element) return;
    let timer = 0;
    let frame = 0;
    const settle = () => {
      const index = indexInView();
      if (target.current !== null && target.current !== index && target.current < total) return;
      target.current = null;
      setCurrent(index);
      if (!isQuiet.current)
        setAnnounced((before) => (before === "" && index === 0 ? before : place(index + 1, total)));
      isQuiet.current = false;
    };
    const follow = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, SETTLE_MS);
      if (target.current !== null || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setCurrent(indexInView());
      });
    };
    element.addEventListener("scroll", follow, { passive: true });
    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      element.removeEventListener("scroll", follow);
    };
  }, [indexInView, total, place]);

  const goTo = (index: number) => {
    const element = track.current;
    if (!element) return;
    const next = (index + total) % total;
    target.current = next;
    setCurrent(next);
    const direction = getComputedStyle(element).direction === "rtl" ? -1 : 1;
    element.scrollTo({ left: direction * next * element.clientWidth });
  };
  const from = () => target.current ?? current;
  const advance = useRef<() => void>(() => undefined);
  advance.current = () => {
    const isBusy = section.current?.matches(":hover, :focus-within");
    if (isBusy || document.visibilityState !== "visible") return;
    isQuiet.current = true;
    goTo(from() + 1);
  };
  useEffect(() => {
    if (everyMs === undefined) return;
    const timer = window.setInterval(() => advance.current(), everyMs);
    return () => window.clearInterval(timer);
  }, [everyMs]);
  /** Whoever chooses one wants to look at it. */
  const choose = (index: number) => {
    setMoving(false);
    goTo(index);
  };

  return (
    <section
      ref={section}
      className={styles.carousel}
      aria-roledescription={labels.carousel}
      aria-label={label}
    >
      <div
        className={styles.track}
        ref={track}
        onPointerDown={() => setMoving(false)}
        onWheel={() => setMoving(false)}
      >
        {items.map((item, index) => (
          // biome-ignore lint/a11y/useSemanticElements: a slide is a group, not a set of fields.
          <div
            key={item.id}
            role="group"
            className={styles.slide}
            aria-roledescription={labels.slide}
            aria-label={place(index + 1, total)}
          >
            {item.content}
          </div>
        ))}
      </div>
      {total > 1 && (
        <>
          <div className={styles.controls}>
            <IconButton className={styles.arrow} label={labels.previous} onClick={() => choose(from() - 1)}>
              <ChevronLeft size="1.25rem" aria-hidden />
            </IconButton>
            <div className={styles.lines}>
              {items.map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  aria-label={item.name}
                  aria-current={index === current ? "true" : undefined}
                  onClick={() => choose(index)}
                />
              ))}
            </div>
            <IconButton className={styles.arrow} label={labels.next} onClick={() => choose(from() + 1)}>
              <ChevronRight size="1.25rem" aria-hidden />
            </IconButton>
            {auto && (
              <IconButton label={isMoving ? auto.pause : auto.play} onClick={() => setMoving(!isMoving)}>
                {isMoving ? <Pause size="1.125rem" aria-hidden /> : <Play size="1.125rem" aria-hidden />}
              </IconButton>
            )}
          </div>
          <p className={styles.status} role="status">
            {announced}
          </p>
        </>
      )}
    </section>
  );
}
