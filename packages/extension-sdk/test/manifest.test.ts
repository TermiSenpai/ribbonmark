import { describe, expect, test } from "vitest";
import { manifestSchema, speaking } from "../src/index.ts";

const manifest = manifestSchema.parse({
  id: "org.example.poems",
  name: "Poemas",
  version: "1.0.0",
  api: 1,
  description: "Unos poemas.",
  language: "es",
  settings: [
    { type: "text", key: "user", label: "Usuario", help: "Si lo pide." },
    {
      type: "choice",
      key: "order",
      label: "Orden",
      options: [
        { value: "book", label: "El del libro" },
        { value: "short", label: "Los breves primero" },
      ],
    },
  ],
  translations: {
    en: {
      name: "Poems",
      settings: { user: { label: "User" }, order: { label: "Order", options: { book: "As in the book" } } },
    },
    "pt-BR": { name: "Poesias" },
  },
});

describe("an extension in several languages", () => {
  test("says what it can in the one that is asked for", () => {
    const english = speaking(manifest, "en-GB,en;q=0.9");
    expect(english).toMatchObject({ name: "Poems", description: "Unos poemas." });
    expect(english.settings).toMatchObject([
      { key: "user", label: "User", help: "Si lo pide." },
      {
        label: "Order",
        options: [
          { value: "book", label: "As in the book" },
          { value: "short", label: "Los breves primero" },
        ],
      },
    ]);
    expect(speaking(manifest, "pt-PT").name).toBe("Poesias");
  });

  test("its own language is the one it is written in", () => {
    expect(speaking(manifest, "es-MX,en")).toMatchObject({ name: "Poemas" });
  });

  test("the first one known is used, and otherwise English", () => {
    expect(speaking(manifest, "fr, es;q=0.8").name).toBe("Poemas");
    expect(speaking(manifest, "fr").name).toBe("Poems");
    expect(speaking(manifest, undefined).name).toBe("Poems");
    const single = manifestSchema.parse({ id: "org.a", name: "One", version: "1.0.0", api: 1 });
    expect(speaking(single, "fr").name).toBe("One");
  });
});
