import { Pause, Play, SkipBack, SkipForward, Timer, TimerOff, X } from "lucide-react";
import { cx } from "../cx.ts";
import { IconButton, iconButtonClass } from "./button.tsx";
import { Menu } from "./menu.tsx";
import styles from "./voice-bar.module.css";

/** What the voice that reads a chapter is doing, and how to lead it. */
export function VoiceBar({
  title,
  text,
  playing,
  raised,
  labels,
  onToggle,
  onSkip,
  rate,
  onRate,
  timer,
  onClose,
}: {
  title: string;
  text: string;
  playing: boolean;
  /** The lower bar of the reader is in view: this one goes on top of it. */
  raised: boolean;
  labels: {
    bar: string;
    play: string;
    pause: string;
    previous: string;
    next: string;
    rate: string;
    timer: string;
    close: string;
  };
  onToggle: () => void;
  onSkip: (by: 1 | -1) => void;
  /** As it is read, with its sign. */
  rate: string;
  onRate: () => void;
  timer: {
    active: boolean;
    options: { id: string; label: string; checked: boolean; onSelect: () => void }[];
  };
  onClose: () => void;
}) {
  const TimerIcon = timer.active ? Timer : TimerOff;
  return (
    <div role="toolbar" aria-label={labels.bar} className={cx(styles.bar, raised && styles.raised)}>
      <IconButton label={labels.previous} onClick={() => onSkip(-1)}>
        <SkipBack size="1.25rem" aria-hidden />
      </IconButton>
      <button
        type="button"
        className={styles.play}
        aria-label={playing ? labels.pause : labels.play}
        title={playing ? labels.pause : labels.play}
        onClick={onToggle}
      >
        {playing ? <Pause size="1.25rem" aria-hidden /> : <Play size="1.25rem" aria-hidden />}
      </button>
      <IconButton label={labels.next} onClick={() => onSkip(1)}>
        <SkipForward size="1.25rem" aria-hidden />
      </IconButton>
      <div className={styles.text}>
        <strong>{title}</strong>
        <span>{text}</span>
      </div>
      <button
        type="button"
        className={styles.rate}
        aria-label={labels.rate}
        title={labels.rate}
        onClick={onRate}
      >
        {rate}
      </button>
      <Menu
        label={labels.timer}
        className={cx(iconButtonClass(), timer.active && styles.active)}
        items={timer.options}
      >
        <TimerIcon size="1.25rem" aria-hidden />
      </Menu>
      <IconButton label={labels.close} onClick={onClose}>
        <X size="1.25rem" aria-hidden />
      </IconButton>
    </div>
  );
}
