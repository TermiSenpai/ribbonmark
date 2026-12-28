import type { Media } from "@app/content";
import { cx, IconButton, Range } from "@app/ui";
import { Captions, Maximize, Minimize, Pause, PictureInPicture2, Play, Volume2, VolumeX } from "lucide-react";
import {
  type CSSProperties,
  type KeyboardEvent,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import styles from "./players.module.css";
import { useInView, useReader, wantsLessMotion } from "./reader-context.ts";

const SPEEDS = [1, 1.25, 1.5, 2, 0.75];
const KEY_STEP_SECONDS = 5;
/** The controls of a video leave when the pointer has been still for this long. */
const IDLE_MS = 2500;

/** "4:05", or "1:04:05" from one hour on. */
export function formatClock(seconds: number): string {
  const total = Math.floor(seconds);
  const parts = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60];
  const [first, ...rest] = parts[0] === 0 ? parts.slice(1) : parts;
  return [first, ...rest.map((part) => String(part).padStart(2, "0"))].join(":");
}

type Playback = { playing: boolean; time: number; duration: number; muted: boolean; rate: number };

/** Follows a media element: it is the one that knows what is happening, not React. */
function usePlayback<T extends HTMLMediaElement>(ref: RefObject<T | null>) {
  const [state, setState] = useState<Playback>({
    playing: false,
    time: 0,
    duration: 0,
    muted: false,
    rate: 1,
  });
  const sync = () => {
    const media = ref.current;
    if (!media) return;
    setState({
      playing: !media.paused,
      time: media.currentTime,
      // A recording that is still being written has no end.
      duration: Number.isFinite(media.duration) ? media.duration : 0,
      muted: media.muted,
      rate: media.playbackRate,
    });
  };
  const seek = (time: number) => {
    if (ref.current) ref.current.currentTime = Math.max(0, Math.min(state.duration, time));
    sync();
  };
  return {
    ...state,
    seek,
    toggle: () => {
      const media = ref.current;
      if (!media) return;
      // A failure to start also arrives as an error event, which is the one that is shown.
      if (media.paused) void media.play().catch(() => undefined);
      else media.pause();
    },
    nextSpeed: () => {
      if (ref.current) ref.current.playbackRate = SPEEDS[(SPEEDS.indexOf(state.rate) + 1) % SPEEDS.length]!;
    },
    onKeyDown: (event: KeyboardEvent) => {
      const direction = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!direction || !(event.target instanceof HTMLInputElement)) return;
      event.preventDefault();
      seek((ref.current?.currentTime ?? 0) + direction * KEY_STEP_SECONDS);
    },
    events: {
      onPlay: sync,
      onPause: sync,
      onEnded: sync,
      onTimeUpdate: sync,
      onDurationChange: sync,
      onVolumeChange: sync,
      onRateChange: sync,
    },
  };
}
type Controls = ReturnType<typeof usePlayback>;

function Track({ controls }: { controls: Controls }) {
  const { labels } = useReader();
  const { time, duration, seek } = controls;
  return (
    <Range
      tone="progress"
      aria-label={labels.player.position}
      valueText={`${formatClock(time)} / ${formatClock(duration)}`}
      value={Math.min(time, duration)}
      min={0}
      max={duration}
      step={0.1}
      onChange={seek}
    />
  );
}

function Clock({ controls: { time, duration } }: { controls: Controls }) {
  return (
    <span className={styles.clock} aria-hidden>
      {formatClock(time)}
      <span> / {formatClock(duration)}</span>
    </span>
  );
}

function Speed({ controls: { rate, nextSpeed } }: { controls: Controls }) {
  const { labels } = useReader();
  const text = rate.toLocaleString(document.documentElement.lang || undefined);
  return (
    <button
      type="button"
      className={styles.speed}
      aria-label={labels.player.speed(text)}
      title={labels.player.speed(text)}
      onClick={nextSpeed}
    >
      {text}×
    </button>
  );
}

export function AudioPlayer({
  media,
  onError,
}: {
  media: Extract<Media, { kind: "audio" }>;
  onError: () => void;
}) {
  const { labels, assetUrl, reportSound } = useReader();
  const ref = useRef<HTMLAudioElement>(null);
  const controls = usePlayback(ref);
  const { playing, toggle, events } = controls;
  const title = media.alt || media.caption || "";
  const Icon = playing ? Pause : Play;

  const report = (isPlaying: boolean) => {
    if (ref.current) reportSound(ref.current, { title, playing: isPlaying, toggle });
  };
  useEffect(() => {
    const audio = ref.current;
    return () => {
      if (audio) reportSound(audio, null);
    };
  }, [reportSound]);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the keys belong to the track inside.
    <div className={styles.audio} data-player onKeyDown={controls.onKeyDown}>
      <audio
        ref={ref}
        src={assetUrl(media.src)}
        preload="metadata"
        {...events}
        onPlay={() => {
          events.onPlay();
          report(true);
        }}
        onPause={() => {
          events.onPause();
          report(false);
        }}
        onEnded={() => {
          events.onEnded();
          if (ref.current) reportSound(ref.current, null);
        }}
        onError={onError}
      />
      <button
        type="button"
        className={styles.play}
        aria-label={`${playing ? labels.player.pause : labels.player.play}${title && `: ${title}`}`}
        onClick={toggle}
      >
        <Icon size="1.25rem" aria-hidden />
      </button>
      <div className={styles.sound}>
        <div className={styles.line}>
          <strong>{title}</strong>
          <Clock controls={controls} />
          <Speed controls={controls} />
        </div>
        <Track controls={controls} />
      </div>
    </div>
  );
}

/** A video starts by itself when it is well inside the screen, not when its edge shows. */
const WELL_INSIDE = "-25% 0px";

type PhoneVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };

export function VideoPlayer({
  media,
  onError,
}: {
  media: Extract<Media, { kind: "video" }>;
  onError: () => void;
}) {
  const { labels, assetUrl, choices = {} } = useReader();
  const { autoplaysVideos, showsSubtitles = false, savesData } = choices;
  const frame = useRef<HTMLDivElement>(null);
  const ref = useRef<HTMLVideoElement>(null);
  const controls = usePlayback(ref);
  const { playing, muted, events } = controls;
  /** Whoever stopped it does not want it to start again when they come back. */
  const isDone = useRef(false);
  const toggle = () => {
    isDone.current = playing;
    controls.toggle();
  };
  const [captions, setCaptions] = useState(showsSubtitles);
  const [isFull, setFull] = useState(false);
  const [size, setSize] = useState({ width: media.width, height: media.height });
  const idle = useIdle(playing);
  const Icon = playing ? Pause : Play;

  // Left behind, a video would go on talking about something that is no longer in view.
  useInView(
    ref,
    useCallback((visible: boolean) => {
      const video = ref.current;
      const elsewhere = document.pictureInPictureElement === video || document.fullscreenElement;
      if (video && !visible && !elsewhere) video.pause();
    }, []),
  );
  const startsAlone = autoplaysVideos && !savesData;
  useInView(
    ref,
    useCallback(
      (visible: boolean) => {
        const video = ref.current;
        if (!video?.paused || !visible || !startsAlone || isDone.current || wantsLessMotion()) return;
        // With sound it would startle, and no browser allows it. If it was turned on, it stays.
        if (video.currentTime === 0) video.muted = true;
        void video.play().catch(() => undefined);
      },
      [startsAlone],
    ),
    WELL_INSIDE,
  );
  useEffect(() => {
    const [track] = ref.current?.textTracks ?? [];
    if (track && showsSubtitles) track.mode = "showing";
  }, [showsSubtitles]);
  useEffect(() => {
    const update = () => setFull(document.fullscreenElement === frame.current);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);

  const toggleCaptions = () => {
    const [track] = ref.current?.textTracks ?? [];
    if (track) track.mode = captions ? "hidden" : "showing";
    setCaptions(!captions);
  };
  const toggleFull = () => {
    const video = ref.current as PhoneVideo | null;
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (frame.current?.requestFullscreen) void frame.current.requestFullscreen().catch(() => undefined);
    else video?.webkitEnterFullscreen?.();
  };
  const toggleSmall = () => {
    if (document.pictureInPictureElement) void document.exitPictureInPicture();
    else void ref.current?.requestPictureInPicture().catch(() => undefined);
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: it only notices the pointer; every action has its button.
    <div
      ref={frame}
      className={cx(styles.video, playing && styles.playing, playing && idle.active && styles.idle)}
      style={
        size.width && size.height
          ? ({ "--width": size.width, "--height": size.height } as CSSProperties)
          : undefined
      }
      data-player
      onPointerMove={(event) => event.pointerType === "mouse" && idle.wake()}
      onFocus={idle.wake}
      onKeyDown={(event) => {
        idle.wake();
        controls.onKeyDown(event);
      }}
    >
      <video
        ref={ref}
        src={assetUrl(media.src)}
        poster={media.poster && assetUrl(media.poster)}
        width={size.width ?? 1280}
        height={size.height ?? 720}
        playsInline
        preload={savesData ? "none" : "metadata"}
        {...{ loading: "lazy" }}
        aria-label={media.alt}
        {...events}
        onEnded={() => {
          isDone.current = true;
          events.onEnded();
        }}
        onLoadedMetadata={({ currentTarget: { videoWidth, videoHeight } }) => {
          if (!media.width && videoWidth && videoHeight) setSize({ width: videoWidth, height: videoHeight });
        }}
        onClick={() => {
          // With a finger, the first tap brings the controls back.
          if (playing && idle.active) idle.wake();
          else toggle();
        }}
        onError={onError}
      >
        {media.captions && (
          <track
            kind="captions"
            src={assetUrl(media.captions)}
            label={labels.player.captions}
            ref={liftCaptions}
          />
        )}
      </video>
      <button
        type="button"
        className={cx(styles.play, styles.middle)}
        aria-label={playing ? labels.player.pause : labels.player.play}
        onClick={toggle}
      >
        <Icon size="1.625rem" aria-hidden />
      </button>
      <div className={styles.controls}>
        <IconButton
          label={muted ? labels.player.unmute : labels.player.mute}
          onClick={() => {
            if (ref.current) ref.current.muted = !muted;
          }}
        >
          {muted ? <VolumeX size="1.125rem" aria-hidden /> : <Volume2 size="1.125rem" aria-hidden />}
        </IconButton>
        <Clock controls={controls} />
        <Track controls={controls} />
        <Speed controls={controls} />
        {media.captions && (
          <IconButton label={labels.player.captions} aria-pressed={captions} onClick={toggleCaptions}>
            <Captions size="1.125rem" aria-hidden />
          </IconButton>
        )}
        {document.pictureInPictureEnabled && (
          <IconButton className={styles.small} label={labels.player.pictureInPicture} onClick={toggleSmall}>
            <PictureInPicture2 size="1.125rem" aria-hidden />
          </IconButton>
        )}
        <IconButton
          label={isFull ? labels.player.exitFullscreen : labels.player.fullscreen}
          onClick={toggleFull}
        >
          {isFull ? <Minimize size="1.125rem" aria-hidden /> : <Maximize size="1.125rem" aria-hidden />}
        </IconButton>
      </div>
    </div>
  );
}

/** The last lines of the picture are under the controls. */
const CAPTION_LINE = -4;

/** The captions arrive when they are first shown. React does not listen to that event. */
function liftCaptions(element: HTMLTrackElement | null) {
  const lift = () => {
    for (const cue of element?.track.cues ?? []) {
      if (cue instanceof VTTCue && cue.line === "auto") cue.line = CAPTION_LINE;
    }
  };
  element?.addEventListener("load", lift);
  return () => element?.removeEventListener("load", lift);
}

function useIdle(running: boolean) {
  const [active, setActive] = useState(false);
  const timer = useRef(0);
  const wake = useCallback(() => {
    setActive(false);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setActive(true), IDLE_MS);
  }, []);
  useEffect(() => {
    if (running) wake();
    return () => window.clearTimeout(timer.current);
  }, [running, wake]);
  return { active, wake };
}
