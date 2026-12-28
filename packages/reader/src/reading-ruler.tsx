import { useEffect, useRef } from "react";
import styles from "./reading-ruler.module.css";

/** Leaves in the light the lines being read. It goes with the mouse; with a finger it stays and the text moves. */
export function ReadingRuler() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const follow = (event: PointerEvent) => {
      if (event.pointerType === "mouse") ref.current?.style.setProperty("--at", `${event.clientY}px`);
    };
    window.addEventListener("pointermove", follow, { passive: true });
    return () => window.removeEventListener("pointermove", follow);
  }, []);
  return <div ref={ref} className={styles.ruler} aria-hidden data-reading-ruler />;
}
