import type { Block, ContentDocument } from "@app/content";
import { type CSSProperties, Fragment, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import chapter from "./chapter-view.module.css";
import { type ComicPage, comicPages, screensOf } from "./comic-pages.ts";
import styles from "./comic-view.module.css";
import { type Margins, marginsOf, NO_MARGINS } from "./margins.ts";
import { BlockRibbon } from "./marks.tsx";
import type { Picture } from "./pictures.ts";
import { useAnimation, useReader } from "./reader-context.ts";
import { followZoom } from "./screen-zoom.ts";

/** How pages of pictures are put on screen. */
export type ComicLook = {
  kind: "pages";
  columns: 1 | 2;
  coverAlone: boolean;
  fit: "screen" | "width" | "height" | "original";
  /** Leaves out the empty edges of the pages. */
  trim: boolean;
};

/** How pictures are put one under another. */
export type StripLook = {
  kind: "strip";
  /** Pixels. Never wider than the screen. */
  width: number;
  /** Pixels between two pictures. */
  gap: number;
};

/** Width of a page that nobody measured, for a height of 1. */
const USUAL_RATIO = 2 / 3;
/** Dots across the small copy where the margins are looked for. */
const SAMPLE = 200;

/** Pages of pictures in screens of one or two, for `ScreenTracker`. */
export function ComicView({
  document,
  look,
  drawBlock,
}: {
  document: ContentDocument;
  look: ComicLook;
  drawBlock: (block: Block) => ReactNode;
}) {
  const { columns, coverAlone, fit, trim } = look;
  const holder = useRef<HTMLDivElement>(null);
  const pages = useMemo(() => comicPages(document), [document]);
  const screens = useMemo(() => screensOf(pages, { columns, coverAlone }), [pages, columns, coverAlone]);
  const { ratios, margins } = useMeasures(holder, trim);

  useEffect(() => {
    const box = holder.current?.closest<HTMLElement>("[data-paged]");
    return box ? followZoom(box) : undefined;
  }, []);

  const shapeOf = ({ picture }: ComicPage) => {
    const own = picture && margins.get(picture.src);
    const { left, right, top, bottom } = (trim && own) || NO_MARGINS;
    const across = 1 - left - right;
    const down = 1 - top - bottom;
    const whole =
      picture?.width && picture.height
        ? picture.width / picture.height
        : ((picture && ratios.get(picture.src)) ?? USUAL_RATIO);
    return { ratio: (whole * across) / down, left, top, across, down };
  };

  return (
    <div ref={holder} className={styles.screens} data-fit={fit}>
      {screens.map((screen) => {
        const [first = 0] = screen;
        const seen = screen.map((index) => ({ index, page: pages[index]!, shape: shapeOf(pages[index]!) }));
        const natural = Math.max(...seen.map(({ page }) => page.picture?.height ?? 0));
        const measures = {
          "--sum": seen.reduce((sum, { shape }) => sum + shape.ratio, 0),
          ...(natural > 0 && { "--natural": `${natural}px` }),
        } as CSSProperties;
        return (
          <section key={first} className={styles.screen} style={measures} data-screen>
            <div className={styles.pages}>
              {seen.map(({ index, page, shape }) =>
                page.picture ? (
                  <PicturePage key={index} index={index} page={page} picture={page.picture} shape={shape} />
                ) : (
                  <div key={index} className={styles.words} data-page={index} dir="ltr">
                    <div className={chapter.chapter}>{page.blocks?.map(drawBlock)}</div>
                  </div>
                ),
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** Pictures one under another, for `PositionTracker`. */
export function StripView({
  document,
  look: { width, gap },
  drawBlock,
}: {
  document: ContentDocument;
  look: StripLook;
  drawBlock: (block: Block) => ReactNode;
}) {
  const pages = useMemo(() => comicPages(document), [document]);
  const parts = useMemo(() => Map.groupBy(pages, ({ blockId }) => blockId), [pages]);
  const measures = { "--strip-width": `${width}px`, "--strip-gap": `${gap}px` } as CSSProperties;
  let number = 0;
  return (
    <div className={styles.strip} style={measures}>
      {[...parts].map(([blockId, own]) =>
        own[0]!.blocks ? (
          <div key={blockId} className={`${chapter.chapter} ${styles.between}`}>
            {own[0]!.blocks.map(drawBlock)}
          </div>
        ) : (
          <div key={blockId} className={styles.piece} data-block-id={blockId}>
            <BlockRibbon blockId={blockId} />
            {own.map(({ picture, fraction }) => (
              <Fragment key={fraction}>
                <StripPicture picture={picture!} number={++number} />
                {picture!.text && <p className={styles.name}>{picture!.text}</p>}
              </Fragment>
            ))}
          </div>
        ),
      )}
    </div>
  );
}

function StripPicture({ picture, number }: { picture: Picture; number: number }) {
  const { labels, assetUrl, stillUrl, pictureUrl = assetUrl, slices } = useReader();
  const { moving } = useAnimation();
  const { src, width, height, animated } = picture;
  const alt = picture.alt || labels.page(number);
  const shared = { decoding: "async", draggable: false } as const;
  if (!slices || !width || !height || animated || height <= slices.height * 2) {
    return (
      <img
        {...shared}
        src={animated ? (moving ? assetUrl(src) : stillUrl(src)) : pictureUrl(src)}
        alt={alt}
        loading="lazy"
        width={width}
        height={height}
      />
    );
  }
  return Array.from({ length: Math.ceil(height / slices.height) }, (_, index) => (
    <img
      {...shared}
      key={`${index}`}
      src={slices.url(src, index)}
      alt={index === 0 ? alt : ""}
      loading="lazy"
      width={width}
      height={Math.min(slices.height, height - index * slices.height)}
    />
  ));
}

type Shape = { ratio: number; left: number; top: number; across: number; down: number };

function PicturePage({
  index,
  page,
  picture,
  shape,
}: {
  index: number;
  page: ComicPage;
  picture: Picture;
  shape: Shape;
}) {
  const { labels, assetUrl, stillUrl, pictureUrl = assetUrl } = useReader();
  const { moving } = useAnimation();
  const [failed, setFailed] = useState(false);
  const { src, animated } = picture;
  const place = { "data-page": index, "data-block-id": page.blockId, "data-fraction": page.fraction };
  const { ratio, left, top, across, down } = shape;
  const cut = {
    inlineSize: `${100 / across}%`,
    blockSize: `${100 / down}%`,
    left: `${(-100 * left) / across}%`,
    top: `${(-100 * top) / down}%`,
  };
  return (
    <div {...place} className={styles.page} style={{ "--ratio": ratio } as CSSProperties}>
      <BlockRibbon blockId={page.blockId} />
      {picture.text && <p className={styles.name}>{picture.text}</p>}
      {failed ? (
        <div className={styles.failed} dir="ltr">
          <p>{labels.mediaFailed}</p>
          <button type="button" onClick={() => setFailed(false)}>
            {labels.retry}
          </button>
        </div>
      ) : (
        <img
          src={animated ? (moving ? assetUrl(src) : stillUrl(src)) : pictureUrl(src)}
          alt={picture.alt || labels.page(index + 1)}
          loading="lazy"
          decoding="async"
          draggable={false}
          data-source={picture.src}
          style={cut}
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}

/** What is only known once a picture arrives: its shape, if nobody said it, and its empty edges. */
function useMeasures(holder: { current: HTMLElement | null }, trim: boolean) {
  const [ratios, setRatios] = useState<ReadonlyMap<string, number>>(new Map());
  const [margins, setMargins] = useState<ReadonlyMap<string, Margins>>(new Map());

  useEffect(() => {
    const element = holder.current;
    if (!element) return;
    const measured = new Set<string>();
    const measure = (picture: HTMLImageElement) => {
      const { source } = picture.dataset;
      if (!source || measured.has(source) || picture.naturalWidth === 0) return;
      measured.add(source);
      const ratio = picture.naturalWidth / picture.naturalHeight;
      setRatios((before) => (before.get(source) === ratio ? before : new Map(before).set(source, ratio)));
      if (!trim) return;
      const found = emptyEdges(picture);
      setMargins((before) => new Map(before).set(source, found));
    };
    const arrived = ({ target }: Event) => target instanceof HTMLImageElement && measure(target);
    element.addEventListener("load", arrived, true);
    for (const picture of element.querySelectorAll("img")) if (picture.complete) measure(picture);
    return () => element.removeEventListener("load", arrived, true);
  }, [holder, trim]);
  return { ratios, margins };
}

function emptyEdges(picture: HTMLImageElement): Margins {
  const canvas = document.createElement("canvas");
  canvas.width = SAMPLE;
  canvas.height = Math.max(1, Math.round((SAMPLE * picture.naturalHeight) / picture.naturalWidth));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return NO_MARGINS;
  try {
    context.drawImage(picture, 0, 0, canvas.width, canvas.height);
    return marginsOf(context.getImageData(0, 0, canvas.width, canvas.height));
  } catch {
    return NO_MARGINS;
  }
}
