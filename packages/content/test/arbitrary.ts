import * as fc from "fast-check";
import type { Block, ContentDocument, Inline, Mark, Media } from "../src/index.ts";
import { CONTENT_VERSION, calloutKinds, readingProfiles } from "../src/index.ts";

const text = fc
  .string({ minLength: 1, maxLength: 12, unit: "grapheme" })
  .map((value) => value.replace(/[\r\n]/g, " "));

const mark = fc.oneof(
  fc.constantFrom<Mark>(
    { type: "bold" },
    { type: "italic" },
    { type: "underline" },
    { type: "strike" },
    { type: "superscript" },
    { type: "code" },
  ),
  fc.constantFrom("en", "fr").map((lang): Mark => ({ type: "language", lang })),
  fc
    .constantFrom("https://example.org/", "https://example.org/b")
    .map((href): Mark => ({ type: "link", href })),
);
const marks = fc.uniqueArray(mark, { maxLength: 3, selector: (item) => item.type });

const inline = (notes: readonly string[]): fc.Arbitrary<Inline> =>
  fc.oneof(
    { weight: 6, arbitrary: fc.record({ type: fc.constant("text" as const), text, marks }) },
    { weight: 1, arbitrary: fc.constant<Inline>({ type: "break" }) },
    ...(notes.length > 0
      ? [
          {
            weight: 1,
            arbitrary: fc
              .constantFrom(...notes)
              .map((footnoteId): Inline => ({ type: "footnoteRef", footnoteId })),
          },
        ]
      : []),
  );

const optional = <T>(value: fc.Arbitrary<T>) => fc.option(value, { nil: undefined });

const media: fc.Arbitrary<Media> = fc
  .record({
    kind: fc.constantFrom("image" as const, "video" as const, "audio" as const),
    src: fc.uuid(),
    alt: fc.string(),
    caption: optional(fc.string()),
    credit: optional(fc.string()),
    placement: optional(fc.constantFrom("column" as const, "wide" as const, "plate" as const)),
    spoiler: optional(fc.boolean()),
  })
  .chain((value) =>
    value.kind === "image" ? optional(fc.string()).map((text) => ({ ...value, text })) : fc.constant(value),
  )
  .map((value) => JSON.parse(JSON.stringify(value)) as Media);

type Draft = Block extends infer B ? (B extends { id: string } ? Omit<B, "id"> : never) : never;

const block = (notes: readonly string[]) => {
  const content = fc.array(inline(notes), { maxLength: 4 });
  const { any } = fc.letrec<{ any: Draft; many: Draft[] }>((tie) => ({
    many: fc.array(tie("any"), { minLength: 1, maxLength: 3 }),
    any: fc.oneof(
      { maxDepth: 2, depthSize: "small" },
      fc.record({ type: fc.constant("paragraph" as const), content }),
      fc.record({
        type: fc.constant("heading" as const),
        level: fc.constantFrom(2 as const, 3 as const, 4 as const),
        content,
      }),
      fc.record({ type: fc.constant("verse" as const), content }),
      fc.record({ type: fc.constant("code" as const), text: fc.string() }),
      fc.constant({ type: "sceneBreak" as const }),
      fc.record({ type: fc.constant("media" as const), media }),
      fc.record({
        type: fc.constant("gallery" as const),
        items: fc.array(media, { minLength: 1, maxLength: 3 }),
      }),
      fc.record({ type: fc.constant("unknown" as const), originalType: fc.string(), raw: fc.jsonValue() }),
      fc.integer({ min: 1, max: 3 }).chain((columns) => {
        const row = fc.array(content, { minLength: columns, maxLength: columns });
        return fc.record({
          type: fc.constant("table" as const),
          header: row,
          rows: fc.array(row, { maxLength: 3 }),
        });
      }),
      fc.record({ type: fc.constant("quote" as const), blocks: tie("many") as fc.Arbitrary<Block[]> }),
      fc.record({
        type: fc.constant("callout" as const),
        kind: fc.constantFrom(...calloutKinds),
        blocks: tie("many") as fc.Arbitrary<Block[]>,
      }),
      fc.record({
        type: fc.constant("list" as const),
        ordered: fc.boolean(),
        items: fc.array(tie("many") as fc.Arbitrary<Block[]>, { minLength: 1, maxLength: 3 }),
      }),
    ) as fc.Arbitrary<Draft>,
  }));
  return any;
};

/** Gives every block its own id, in reading order. */
function withIds(blocks: readonly Draft[], next: () => string): Block[] {
  return blocks.map((draft) => {
    const id = next();
    if (draft.type === "quote" || draft.type === "callout") {
      return { ...draft, id, blocks: withIds(draft.blocks, next) };
    }
    if (draft.type === "list") return { ...draft, id, items: draft.items.map((item) => withIds(item, next)) };
    return { ...draft, id } as Block;
  });
}

export const arbitraryDocument: fc.Arbitrary<ContentDocument> = fc
  .uniqueArray(fc.constantFrom("1", "2", "a"), { maxLength: 3 })
  .chain((notes) =>
    fc.record({
      blocks: fc.array(block(notes), { minLength: 1, maxLength: 6 }),
      footnotes: fc.tuple(...notes.map(() => fc.array(block([]), { minLength: 1, maxLength: 2 }))),
      notes: fc.constant(notes),
      readingProfile: fc.option(fc.constantFrom(...readingProfiles), { nil: undefined }),
    }),
  )
  .map(({ blocks, footnotes, notes, readingProfile }) => {
    let count = 0;
    const next = () => `b${++count}`;
    return {
      version: CONTENT_VERSION,
      blocks: withIds(blocks, next),
      footnotes: footnotes.map((note, index) => ({ id: notes[index]!, blocks: withIds(note, next) })),
      ...(readingProfile ? { readingProfile } : {}),
    };
  });
