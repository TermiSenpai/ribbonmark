import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { NoteCard } from "../src/index.ts";

const card = (editor?: React.ReactNode) =>
  renderToStaticMarkup(
    <NoteCard
      color="blue"
      quote="La sal"
      note="Volver aquí"
      source="cap. 2"
      editor={editor}
      labels={{ edit: "Editar", remove: "Borrar" }}
      onEdit={() => undefined}
      onRemove={() => undefined}
    />,
  );

test("a card shows its note and where it is from, unless it is being written", () => {
  for (const html of [card(), card(false)]) {
    expect(html).toContain("Volver aquí");
    expect(html).toContain("cap. 2");
  }
  const writing = card(<textarea />);
  expect(writing).toContain("<textarea");
  expect(writing).not.toContain("Volver aquí");
});
