export type Size = { width: number; height: number };
export type Offset = { x: number; y: number };
/** Enlargement of a picture, and how far its centre is from the centre of the screen. */
export type View = Offset & { scale: number };

export const WHOLE: View = { scale: 1, x: 0, y: 0 };
const MAX_SCALE = 6;

/** Keeps the picture on screen: it can only move as far as its hidden part. */
export function clampView(view: View, stage: Size, picture: Size): View {
  const scale = Math.min(MAX_SCALE, Math.max(1, view.scale));
  const clamp = (value: number, side: keyof Size) => {
    const limit = Math.max(0, (picture[side] * scale - stage[side]) / 2);
    return limit === 0 ? 0 : Math.min(limit, Math.max(-limit, value));
  };
  return { scale, x: clamp(view.x, "width"), y: clamp(view.y, "height") };
}

/** Enlarges around a point, measured from the centre of the screen. */
export function zoomAt(view: View, factor: number, point: Offset, stage: Size, picture: Size): View {
  const scale = Math.min(MAX_SCALE, Math.max(1, view.scale * factor));
  const change = scale / view.scale;
  const x = point.x - (point.x - view.x) * change;
  const y = point.y - (point.y - view.y) * change;
  return clampView({ scale, x, y }, stage, picture);
}
