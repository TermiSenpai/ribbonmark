import type { ContentDocument } from "@app/content";
import { cx, IconButton, iconLink } from "@app/ui";
import { ChevronLeft, ChevronRight, Download, Pause, Play, X, ZoomIn, ZoomOut } from "lucide-react";
import {
  type KeyboardEvent,
  type PointerEvent,
  type Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { shape } from "./media-view.tsx";
import styles from "./media-viewer.module.css";
import { type Picture, picturesOf, reachedPictures } from "./pictures.ts";
import { useAnimation, useReader } from "./reader-context.ts";
import { clampView, type Offset, type View, WHOLE, zoomAt } from "./zoom.ts";

export type ViewerHandle = { open: (key: string, from: HTMLElement) => void };

/** Keeps the viewer apart, so that opening it does not draw the whole chapter again. */
export function ViewerHost({
  ref,
  document: chapter,
  title,
  finished,
}: {
  ref: Ref<ViewerHandle>;
  document: ContentDocument;
  title: string;
  finished: boolean;
}) {
  const [opened, setOpened] = useState<{ pictures: Picture[]; index: number; from: HTMLElement } | null>(
    null,
  );
  useImperativeHandle(
    ref,
    () => ({
      open: (key, from) => {
        const all = picturesOf(chapter);
        const page = from.closest("article");
        const reached = page ? reachedPictures(page, finished) : [];
        const keys = reached.includes(key) ? reached : [key];
        const pictures = keys.flatMap((item) => all.get(item) ?? []);
        if (pictures.length > 0) setOpened({ pictures, index: keys.indexOf(key), from });
      },
    }),
    [chapter, finished],
  );
  if (!opened) return null;
  return (
    <PictureViewer
      title={title}
      pictures={opened.pictures}
      start={opened.index}
      onClose={() => {
        setOpened(null);
        opened.from.focus({ preventScroll: true });
      }}
    />
  );
}

/** Pictures over everything else, one at a time. */
export function PictureViewer({
  title,
  pictures,
  start,
  onClose,
}: {
  title: string;
  pictures: Picture[];
  start: number;
  onClose: () => void;
}) {
  const { labels, assetUrl, stillUrl } = useReader();
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(start);
  const animation = useAnimation();
  const picture = pictures[index]!;
  const total = pictures.length;
  const move = (by: number) => setIndex((current) => Math.min(total - 1, Math.max(0, current + by)));
  // While it is open, nothing behind it can take the focus back.
  const close = () => {
    dialog.current?.close();
    onClose();
  };
  const zoom = useZoom(index, move, close);

  useEffect(() => dialog.current?.showModal(), []);
  // The ones beside it are ready before they are asked for.
  useEffect(() => {
    for (const next of [pictures[index + 1], pictures[index - 1]]) {
      if (next) new Image().src = assetUrl(next.src);
    }
  }, [pictures, index, assetUrl]);

  const handleKey = (event: KeyboardEvent) => {
    const pan = (x: number, y: number) => (zoom.isZoomed ? zoom.pan(x, y) : x !== 0 && move(-Math.sign(x)));
    const actions: Record<string, () => void> = {
      ArrowRight: () => pan(-80, 0),
      ArrowLeft: () => pan(80, 0),
      ArrowUp: () => pan(0, 80),
      ArrowDown: () => pan(0, -80),
      Home: () => setIndex(0),
      End: () => setIndex(total - 1),
      "+": () => zoom.by(1.5),
      "-": () => zoom.by(1 / 1.5),
      "0": zoom.reset,
    };
    const action = actions[event.key];
    if (!action || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    action();
  };

  return (
    <dialog
      ref={dialog}
      className={styles.viewer}
      aria-label={title}
      onKeyDown={handleKey}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <header className={styles.head}>
        <IconButton label={labels.close} onClick={close}>
          <X size="1.375rem" aria-hidden />
        </IconButton>
        <strong className={styles.title}>{title}</strong>
        <span className={styles.count} aria-hidden>
          {labels.viewer.count(index + 1, total)}
        </span>
        {picture.animated && (
          <IconButton
            label={animation.moving ? labels.pauseAnimation : labels.playAnimation}
            onClick={animation.toggle}
          >
            {animation.moving ? <Pause size="1.25rem" aria-hidden /> : <Play size="1.25rem" aria-hidden />}
          </IconButton>
        )}
        <IconButton
          className={styles.zoom}
          label={labels.viewer.zoomOut}
          shortcut="-"
          disabled={!zoom.isZoomed}
          onClick={() => zoom.by(1 / 1.5)}
        >
          <ZoomOut size="1.25rem" aria-hidden />
        </IconButton>
        <IconButton
          className={styles.zoom}
          label={labels.viewer.zoomIn}
          shortcut="+"
          onClick={() => zoom.by(1.5)}
        >
          <ZoomIn size="1.25rem" aria-hidden />
        </IconButton>
        {iconLink(
          // biome-ignore lint/a11y/useAnchorContent: iconLink gives it its icon and its name.
          <a href={assetUrl(picture.src)} download={picture.alt} />,
          labels.download,
          <Download size="1.25rem" aria-hidden />,
        )}
      </header>
      <div
        ref={zoom.stage}
        className={cx(styles.stage, zoom.isZoomed && styles.zoomed)}
        data-stage
        {...zoom.gestures}
      >
        <img
          key={index}
          ref={zoom.picture}
          src={picture.animated && !animation.moving ? stillUrl(picture.src) : assetUrl(picture.src)}
          alt={picture.alt}
          style={shape(picture)}
          draggable={false}
        />
      </div>
      {total > 1 && (
        <>
          <IconButton
            className={cx(styles.arrow, styles.previous)}
            label={labels.viewer.previous}
            disabled={index === 0}
            onClick={() => move(-1)}
          >
            <ChevronLeft size="1.375rem" aria-hidden />
          </IconButton>
          <IconButton
            className={cx(styles.arrow, styles.next)}
            label={labels.viewer.next}
            disabled={index === total - 1}
            onClick={() => move(1)}
          >
            <ChevronRight size="1.375rem" aria-hidden />
          </IconButton>
        </>
      )}
      <footer className={styles.foot}>
        <div className={styles.caption} aria-live="polite">
          {picture.caption && <p>{picture.caption}</p>}
          <p>
            {picture.credit && `${picture.credit}. `}
            <span className={styles.place}>{labels.viewer.count(index + 1, total)}</span>
          </p>
        </div>
        {total > 1 && (
          <ol className={styles.thumbnails}>
            {pictures.map((item, position) => (
              <li key={`${position}-${item.src}`}>
                <Thumbnail
                  label={`${labels.viewer.count(position + 1, total)}${item.alt && `: ${item.alt}`}`}
                  src={item.animated ? stillUrl(item.src) : assetUrl(item.src)}
                  current={position === index}
                  onClick={() => setIndex(position)}
                />
              </li>
            ))}
          </ol>
        )}
      </footer>
    </dialog>
  );
}

function Thumbnail({
  label,
  src,
  current,
  onClick,
}: {
  label: string;
  src: string;
  current: boolean;
  onClick: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (current) ref.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [current]);
  return (
    <button ref={ref} type="button" aria-label={label} aria-current={current || undefined} onClick={onClick}>
      <img src={src} alt="" loading="lazy" decoding="async" />
    </button>
  );
}

/** Pixels before a movement counts as one. */
const TAP = 6;
const SWIPE = 56;
const SWIPE_AWAY = 110;

/** Enlarging and moving a picture. It writes on the element itself: every frame counts. */
function useZoom(index: number, move: (by: number) => void, onClose: () => void) {
  const stage = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLImageElement>(null);
  const view = useRef<View>(WHOLE);
  const fingers = useRef(new Map<number, Offset>());
  const drag = useRef({ x: 0, y: 0, moved: false, pinched: false });
  const [isZoomed, setZoomed] = useState(false);

  const show = useCallback((next: View, offset: Offset = { x: 0, y: 0 }) => {
    view.current = next;
    setZoomed(next.scale > 1);
    const style = picture.current?.style;
    if (style)
      style.transform = `translate(${next.x + offset.x}px, ${next.y + offset.y}px) scale(${next.scale})`;
  }, []);
  const sizes = useCallback(() => {
    const { clientWidth = 0, clientHeight = 0 } = stage.current ?? {};
    const { offsetWidth = 0, offsetHeight = 0 } = picture.current ?? {};
    return [
      { width: clientWidth, height: clientHeight },
      { width: offsetWidth, height: offsetHeight },
    ] as const;
  }, []);
  const fromCentre = useCallback((event: { clientX: number; clientY: number }): Offset => {
    const box = stage.current!.getBoundingClientRect();
    return { x: event.clientX - box.left - box.width / 2, y: event.clientY - box.top - box.height / 2 };
  }, []);
  const by = useCallback(
    (factor: number, point: Offset = { x: 0, y: 0 }) => show(zoomAt(view.current, factor, point, ...sizes())),
    [show, sizes],
  );
  const pan = (x: number, y: number) =>
    show(clampView({ ...view.current, x: view.current.x + x, y: view.current.y + y }, ...sizes()));

  // biome-ignore lint/correctness/useExhaustiveDependencies: another picture starts whole.
  useEffect(() => show(WHOLE), [index, show]);
  // React listens to the wheel without being able to stop the page.
  useEffect(() => {
    const element = stage.current;
    const handle = (event: WheelEvent) => {
      event.preventDefault();
      by(Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.002)), fromCentre(event));
    };
    element?.addEventListener("wheel", handle, { passive: false });
    return () => element?.removeEventListener("wheel", handle);
  }, [by, fromCentre]);

  const release = (event: PointerEvent) => {
    if (!fingers.current.delete(event.pointerId) || fingers.current.size > 0) return;
    const { x, y, pinched } = drag.current;
    if (view.current.scale > 1 || pinched) return;
    show(WHOLE);
    if (event.type === "pointercancel") return;
    if (Math.abs(x) > SWIPE && Math.abs(x) > Math.abs(y)) move(-Math.sign(x));
    else if (event.pointerType === "touch" && y > SWIPE_AWAY) onClose();
  };

  return {
    stage,
    picture,
    isZoomed,
    by,
    pan,
    reset: () => show(WHOLE),
    gestures: {
      onPointerDown: (event: PointerEvent) => {
        if (event.button !== 0) return;
        if (fingers.current.size === 0) drag.current = { x: 0, y: 0, moved: false, pinched: false };
        fingers.current.set(event.pointerId, fromCentre(event));
      },
      onPointerMove: (event: PointerEvent) => {
        const before = fingers.current.get(event.pointerId);
        if (!before) return;
        const here = fromCentre(event);
        const state = drag.current;
        fingers.current.set(event.pointerId, here);
        const other = [...fingers.current].find(([id]) => id !== event.pointerId)?.[1];
        if (other) {
          state.pinched = true;
          state.moved = true;
          const distance = (point: Offset) => Math.hypot(point.x - other.x, point.y - other.y);
          const centre = { x: (here.x + other.x) / 2, y: (here.y + other.y) / 2 };
          by(distance(here) / Math.max(1, distance(before)), centre);
          return;
        }
        state.x += here.x - before.x;
        state.y += here.y - before.y;
        if (!state.moved && Math.hypot(state.x, state.y) > TAP) {
          state.moved = true;
          stage.current?.setPointerCapture(event.pointerId);
        }
        if (view.current.scale > 1) pan(here.x - before.x, here.y - before.y);
        else if (state.moved && !state.pinched) show(WHOLE, { x: state.x, y: Math.max(0, state.y) });
      },
      onPointerUp: release,
      onPointerCancel: release,
      onDoubleClick: (event: { clientX: number; clientY: number }) => {
        if (view.current.scale > 1) show(WHOLE);
        else by(2.5, fromCentre(event));
      },
    },
  };
}
