import { createContext, type RefObject, use, useEffect, useState } from "react";
import type { ReaderLabels } from "./labels.ts";

/** A sound of the chapter that keeps playing while the reader goes on. */
export type Sound = { title: string; playing: boolean; toggle: () => void };

export type Slices = { height: number; url: (src: string, index: number) => string };

export type ReaderTools = {
  labels: ReaderLabels;
  /** Address of a media source. The reader itself knows nothing about the server. */
  assetUrl: (src: string) => string;
  /** Address of the first frame of an animation. */
  stillUrl: (src: string) => string;
  /** How to ask for a very tall picture in parts, that not every device can open whole. */
  slices?: Slices | undefined;
  animationsPaused: boolean;
  openPicture: (key: string, from: HTMLElement) => void;
  reportSound: (source: HTMLMediaElement, sound: Sound | null) => void;
};

export const ReaderContext = createContext<ReaderTools | null>(null);

export function useReader(): ReaderTools {
  const tools = use(ReaderContext);
  if (!tools) throw new Error("Media are drawn inside a ChapterView");
  return tools;
}

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function useReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia(REDUCED_MOTION).matches);
  useEffect(() => {
    const query = window.matchMedia(REDUCED_MOTION);
    const update = () => setReduced(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return reduced;
}

/** Whether an animation should be moving: what was asked of it, or else the general choice. */
export function useAnimation() {
  const { animationsPaused } = useReader();
  const reduced = useReducedMotion();
  const [choice, setChoice] = useState<{ moving: boolean; general: boolean } | null>(null);
  // Stopping or starting everything also counts for the ones chosen one by one before.
  if (choice && choice.general !== animationsPaused) setChoice(null);
  const moving = choice?.moving ?? (!animationsPaused && !reduced);
  return { moving, toggle: () => setChoice({ moving: !moving, general: animationsPaused }) };
}

export function useInView(ref: RefObject<Element | null>, onChange?: (visible: boolean) => void) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver((entries) => {
      const isVisible = entries.at(-1)?.isIntersecting ?? false;
      setVisible(isVisible);
      onChange?.(isVisible);
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref, onChange]);
  return visible;
}
