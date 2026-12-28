import { type ReactNode, type SyntheticEvent, useMemo } from "react";
import type { ReaderLabels } from "./labels.ts";
import { ReaderContext, type ReaderTools } from "./reader-context.ts";

/** Lets the media of a chapter be shown outside of it, as in the album of a work. */
export function MediaSurface({
  labels,
  assetUrl,
  stillUrl,
  className,
  children,
}: Pick<ReaderTools, "assetUrl" | "stillUrl"> & {
  labels: ReaderLabels;
  className?: string | undefined;
  children: ReactNode;
}) {
  const tools = useMemo(
    (): ReaderTools => ({
      labels,
      assetUrl,
      stillUrl,
      animationsPaused: false,
      openPicture: () => undefined,
      reportSound: () => undefined,
    }),
    [labels, assetUrl, stillUrl],
  );
  return (
    <ReaderContext value={tools}>
      <div className={className} onPlayCapture={silenceOthers}>
        {children}
      </div>
    </ReaderContext>
  );
}

export function silenceOthers({ currentTarget, target }: SyntheticEvent<HTMLElement>) {
  for (const media of currentTarget.querySelectorAll<HTMLMediaElement>("video, audio")) {
    if (media !== target) media.pause();
  }
}
