// @vitest-environment jsdom
import type { ContentDocument } from "@app/content";
import { expect, onTestFinished, test, vi } from "vitest";
import { ChapterEditor, type UploadedFile } from "../src/chapter-editor.ts";
import { moveBlock } from "../src/commands.ts";
import { p } from "./type.ts";

function open(document: Partial<ContentDocument> = {}, upload = vi.fn()) {
  let count = 0;
  const onChange = vi.fn();
  const onUploadError = vi.fn();
  const editor = new ChapterEditor({
    document: { version: 1, blocks: [], footnotes: [], ...document },
    createId: () => `new${++count}`,
    placeholders: { empty: "EMPTY", line: "LINE" },
    upload,
    onChange,
    onUploadError,
  });
  const unmount = editor.mount(
    globalThis.document.body.appendChild(globalThis.document.createElement("div")),
    {},
  );
  onTestFinished(unmount);
  const types = () => editor.document().blocks.map((block) => block.type);
  return { editor, onChange, onUploadError, types };
}
const file = (name: string, type: string) => new File(["x"], name, { type });

test("tells about changes in the text, and not about the cursor", () => {
  const { editor, onChange } = open({ blocks: [p("a", "Uno"), p("b", "Dos")] });
  editor.run((state, dispatch) => {
    dispatch?.(state.tr.setMeta("nothing", true));
    return true;
  });
  expect(onChange).not.toHaveBeenCalled();
  editor.run(moveBlock(1));
  expect(onChange).toHaveBeenCalledOnce();
  expect(editor.document().blocks.map((block) => block.id)).toEqual(["b", "a"]);
});

test("a picture appears where it was asked for, however much is written meanwhile", async () => {
  const { promise, resolve } = Promise.withResolvers<UploadedFile>();
  const { editor } = open(
    { blocks: [p("a", "Uno"), p("b", "Dos")] },
    vi.fn(() => promise),
  );
  const done = editor.addFiles([file("faro.png", "image/png")]);
  expect(editor.islands().map((island) => island.content)).toMatchObject([
    { type: "upload", name: "faro.png" },
  ]);
  editor.run((state, dispatch) => {
    dispatch?.(state.tr.insertText("Antes ", 1));
    return true;
  });
  resolve({ kind: "image", src: "x", width: 10, height: 5 });
  await done;
  expect(editor.document().blocks).toMatchObject([
    { id: "a", type: "paragraph" },
    { type: "media", media: { kind: "image", src: "x", alt: "", width: 10, height: 5 } },
    { id: "b", type: "paragraph" },
  ]);
  expect(editor.islands().map((island) => island.content.type)).toEqual(["media"]);
});

test("several pictures keep the order in which they were chosen, or go together in a gallery", async () => {
  const upload = vi.fn(async ({ name }: File): Promise<UploadedFile> => {
    if (name === "1.png") await new Promise((resolve) => setTimeout(resolve, 5));
    return { kind: "image", src: name };
  });
  const files = [file("1.png", "image/png"), file("2.png", "image/png")];
  const separate = open({ blocks: [p("a", "Uno")] }, upload);
  await separate.editor.addFiles(files);
  expect(separate.editor.document().blocks).toMatchObject([
    { id: "a" },
    { media: { src: "1.png" } },
    { media: { src: "2.png" } },
    { type: "paragraph" },
  ]);
  const together = open({ blocks: [p("a", "Uno")] }, upload);
  await together.editor.addFiles(files, { asGallery: true });
  expect(together.editor.document().blocks[1]).toMatchObject({
    type: "gallery",
    items: [{ src: "1.png" }, { src: "2.png" }],
  });
});

test("a file that fails is told and leaves nothing behind", async () => {
  const { editor, onUploadError, types } = open(
    { blocks: [p("a", "Uno")] },
    vi.fn(() => Promise.reject(new Error("no"))),
  );
  await editor.addFiles([file("1.png", "image/png")]);
  expect(onUploadError).toHaveBeenCalledOnce();
  expect(editor.islands()).toEqual([]);
  expect(types()).toEqual(["paragraph"]);
});

test("an upload can be cancelled", async () => {
  const upload = vi.fn(
    (_file: File, { signal }: { signal: AbortSignal }) =>
      new Promise<UploadedFile>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason))),
  );
  const { editor, onUploadError, types } = open({ blocks: [p("a", "Uno")] }, upload);
  const done = editor.addFiles([file("1.png", "image/png")]);
  const [island] = editor.islands();
  if (island?.content.type !== "upload") throw new Error("There is no upload");
  island.content.cancel();
  await done;
  expect(onUploadError).not.toHaveBeenCalled();
  expect(types()).toEqual(["paragraph"]);
});

test("a sound takes its title from the name of the file", async () => {
  const { editor } = open(
    {},
    vi.fn(async (): Promise<UploadedFile> => ({ kind: "audio", src: "x" })),
  );
  await editor.addFiles([file("Mar de fondo.mp3", "audio/mpeg")]);
  expect(editor.document().blocks[0]).toMatchObject({ media: { kind: "audio", alt: "Mar de fondo" } });
});

test("the panel knows what is being edited and changes it", async () => {
  const { editor } = open({
    blocks: [
      { id: "m", type: "media", media: { kind: "image", src: "x", alt: "Un faro" } },
      { id: "c", type: "callout", kind: "letter", blocks: [p("a", "Uno")] },
    ],
  });
  editor.selectBlock("m");
  const target = editor.target();
  if (target?.type !== "media") throw new Error("Not a picture");
  editor.change(target.position, "media", { ...target.media, caption: "De noche" });
  expect(editor.document().blocks[0]).toMatchObject({ media: { alt: "Un faro", caption: "De noche" } });
  expect(editor.target()).toMatchObject({ type: "media", media: { caption: "De noche" } });
  editor.selectBlock("a");
  expect(editor.target()).toMatchObject({ type: "callout", kind: "letter", title: null });
});

test("a slash at the start of a line offers what can be put there", () => {
  const { editor } = open();
  const type = (text: string) =>
    editor.run((state, dispatch) => {
      dispatch?.(state.tr.insertText(text));
      return true;
    });
  type("/au");
  expect(editor.slash()).toMatchObject({ query: "au" });
  editor.dismissSlash();
  type("d");
  expect(editor.slash()).toBeNull();
  editor.clearSlash();
  type("/");
  expect(editor.slash()).toMatchObject({ query: "" });
  editor.clearSlash();
  type("y/o");
  expect(editor.slash()).toBeNull();
});
