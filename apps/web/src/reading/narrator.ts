import { type Block, type ContentDocument, childBlocks, inlineText } from "@app/content";
import type { Point } from "@app/reader";

/** A piece of the chapter that is said in one go. */
export type Passage = { blockId: string; start: number; text: string };

/** Longer than this, some browsers go silent halfway. */
const LONGEST = 220;
const PAUSES = /[,;:—–)…]\s|\s/g;

/** What is said of a chapter, in order. `describe` puts words to a picture; without it, pictures say nothing. */
export function passagesOf(
  document: ContentDocument,
  language: string,
  describe?: (alt: string) => string,
): Passage[] {
  const sentences = new Intl.Segmenter(language, { granularity: "sentence" });
  const visit = (block: Block): Passage[] => {
    switch (block.type) {
      case "paragraph":
      case "heading":
      case "verse":
        return [...sentences.segment(inlineText(block.content))]
          .flatMap(({ segment, index }) => pieces(segment, index))
          .map((piece) => ({ blockId: block.id, ...piece }));
      case "media":
      case "gallery": {
        const items = block.type === "media" ? [block.media] : block.items;
        const said = describe ? items.filter(({ alt }) => alt).map(({ alt }) => describe(alt)) : [];
        return said.map((text) => ({ blockId: block.id, start: 0, text }));
      }
      case "callout":
        // It is covered on the page too.
        return block.kind === "spoiler" || block.kind === "details" ? [] : block.blocks.flatMap(visit);
      default:
        return childBlocks(block).flatMap(visit);
    }
  };
  return document.blocks.flatMap(visit);
}

/** Divides at the last pause that fits, without the spaces around. */
function pieces(sentence: string, offset: number): { start: number; text: string }[] {
  const text = sentence.trim();
  if (!/[\p{L}\p{N}]/u.test(text)) return [];
  const start = offset + sentence.indexOf(text);
  if (text.length <= LONGEST) return [{ start, text }];
  const pauses = [...text.slice(0, LONGEST).matchAll(PAUSES)];
  const strong = pauses.findLast(([found]) => found.length > 1) ?? pauses.at(-1);
  const cut = strong ? strong.index + strong[0].length : LONGEST;
  return [{ start, text: text.slice(0, cut).trim() }, ...pieces(text.slice(cut), start + cut)];
}

/** The passage that goes on from a point of the chapter. */
export function passageAt(document: ContentDocument, passages: readonly Passage[], point: Point | null) {
  if (!point) return 0;
  const inBlock = passages.findLastIndex(
    ({ blockId, start }) => blockId === point.blockId && start <= point.charOffset,
  );
  if (inBlock >= 0) return inBlock;
  const order = new Map<string, number>();
  const visit = (block: Block) => {
    order.set(block.id, order.size);
    childBlocks(block).forEach(visit);
  };
  document.blocks.forEach(visit);
  const here = order.get(point.blockId) ?? 0;
  return Math.max(
    0,
    passages.findIndex(({ blockId }) => order.get(blockId)! >= here),
  );
}

export type NarratorState = { playing: boolean; index: number; failed: boolean };

/**
 * Says a chapter passage by passage. A pause cuts the voice and says the sentence again when it goes on: the
 * pause of the browsers does not work in every device.
 */
export class Narrator {
  private readonly options: {
    passages: readonly Passage[];
    /** Says a text and tells when it is done. Returns how to cut it. */
    say: (text: string, finish: (result: "end" | "error") => void) => () => void;
    onChange: (state: NarratorState) => void;
    onEnd: () => void;
  };
  private cut: (() => void) | null = null;
  /** Changes with each thing said, so that what was cut is not listened to. */
  private turn = 0;
  private deadline: number | null = null;
  state: NarratorState = { playing: false, index: 0, failed: false };

  constructor(options: Narrator["options"]) {
    this.options = options;
  }

  play(index = this.state.index) {
    const passage = this.options.passages[index];
    this.silence();
    if (!passage) return;
    this.set({ playing: true, index, failed: false });
    const turn = this.turn;
    this.cut = this.options.say(passage.text, (result) => {
      if (turn !== this.turn) return;
      this.cut = null;
      if (result === "error") this.set({ playing: false, index, failed: true });
      else this.goOn(index + 1);
    });
  }

  pause() {
    this.silence();
    if (this.state.playing) this.set({ ...this.state, playing: false });
  }

  /** To the start of the next paragraph, of this one or, from its first sentence, of the one before. */
  skip(by: 1 | -1) {
    const { passages } = this.options;
    const { index, playing } = this.state;
    const startOf = (at: number) => {
      const id = passages[at]?.blockId;
      let first = at;
      while (first > 0 && passages[first - 1]?.blockId === id) first--;
      return first;
    };
    const next = passages.findIndex(({ blockId }, at) => at > index && blockId !== passages[index]?.blockId);
    const first = startOf(index);
    const wanted = by === 1 ? next : first < index ? first : startOf(Math.max(0, index - 1));
    if (wanted < 0) return;
    if (playing) this.play(wanted);
    else this.set({ ...this.state, index: wanted });
  }

  /** The moment to stop at, once the sentence is over. */
  stopAt(time: number | null) {
    this.deadline = time;
  }

  private goOn(index: number) {
    const isOver = index >= this.options.passages.length;
    const isTime = this.deadline !== null && Date.now() >= this.deadline;
    if (!isOver && !isTime) return this.play(index);
    if (isTime) this.deadline = null;
    this.set({ playing: false, index: isOver ? 0 : index, failed: false });
    if (isOver && !isTime) this.options.onEnd();
  }

  private silence() {
    this.turn++;
    this.cut?.();
    this.cut = null;
  }

  private set(state: NarratorState) {
    this.state = state;
    this.options.onChange(state);
  }
}
