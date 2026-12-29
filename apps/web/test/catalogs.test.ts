import type { CatalogWork, Extension, ExtensionSetting, Following, Network } from "@app/api-contract";
import { spanish } from "@app/i18n/testing";
import { expect, test } from "vitest";
import {
  addressesOf,
  cardText,
  catalogItems,
  fileText,
  followingText,
  opdsAddress,
  summaryText,
} from "../src/connectors/catalogs.ts";

const { t } = spanish();
const card = { id: "1", title: "La sal", authors: ["Inés"], cover: null, text: "EPUB", workId: null };

test("a card says that it is already here, or what tells it from the others", () => {
  expect(cardText(card, t)).toBe("EPUB");
  expect(cardText({ ...card, text: "" }, t)).toBe("Inés");
  expect(cardText({ ...card, workId: "w" }, t)).toBe("En tu biblioteca");
});

test("the pages of a catalog are one list, without what comes twice", () => {
  const page = (ids: string[], sections: string[] = []) => ({
    sections: sections.map((id) => ({ id, title: id, text: "" })),
    works: ids.map((id) => ({ ...card, id })),
    next: null,
  });
  const { sections, works } = catalogItems([page(["1", "2"], ["a"]), page(["2", "3"], ["a"])]);
  expect(works.map(({ id }) => id)).toEqual(["1", "2", "3"]);
  expect(sections.map(({ id }) => id)).toEqual(["a"]);
});

test("a file is told by its format and its size", () => {
  expect(fileText({ name: "La sal.epub", size: 2_400_000 }, "es")).toMatch(/^EPUB, 2,\d\sMB$/);
  expect(fileText({ name: "La sal.cbz", size: null }, "es")).toBe("CBZ");
});

test("who wrote it, in which language and what it is about", () => {
  const work: CatalogWork = {
    ...card,
    synopsis: "Un faro.",
    language: "es",
    kind: null,
    status: null,
    tags: [],
    files: [],
    chapters: [],
  };
  expect(summaryText(work, "es", t)).toBe("Inés, en español. Un faro.");
  expect(summaryText({ ...work, language: null }, "es", t)).toBe("Inés. Un faro.");
  expect(summaryText({ ...work, authors: [], language: "not a language" }, "es", t)).toBe("Un faro.");
  const long = summaryText({ ...work, synopsis: "palabra ".repeat(200) }, "es", t);
  expect(long.length).toBeLessThan(500);
  expect(long).toMatch(/palabra…$/);
});

test("where an extension goes: what it asks for and what is written in its settings", () => {
  const setting = (fields: Partial<ExtensionSetting>): ExtensionSetting => ({
    key: "address",
    label: "",
    type: "address",
    required: true,
    options: [],
    value: null,
    isSet: false,
    ...fields,
  });
  const extension = (settings: ExtensionSetting[]): Pick<Extension, "hosts" | "settings"> => ({
    hosts: ["*.example.org"],
    settings,
  });
  expect(addressesOf(extension([setting({})]))).toEqual(["*.example.org"]);
  expect(
    addressesOf(
      extension([
        setting({ value: "http://192.168.1.5:8080/opds" }),
        setting({ type: "text", value: "http://other.example" }),
      ]),
    ),
  ).toEqual(["*.example.org", "192.168.1.5:8080"]);
});

test("the address for other apps is one that another device understands, if there is one", () => {
  const network = { open: true, addresses: ["http://192.168.1.20:4300"] } as Network;
  const at = (address: string, known?: Network) => opdsAddress(new URL(address), known);
  expect(at("http://localhost:4300/settings/account", network)).toBe("http://192.168.1.20:4300/opds");
  expect(at("http://localhost:4300/")).toBe("http://localhost:4300/opds");
  expect(at("https://libros.example/", network)).toBe("https://libros.example/opds");
});

test("how it goes with the new chapters of a work", () => {
  const now = new Date("2026-12-29T12:00:00Z");
  const said = (fields: Partial<Following>) =>
    followingText(
      { source: "Poemas", active: true, checkedAt: "2026-12-29T09:00:00.000Z", error: null, ...fields },
      "es",
      t,
      now,
    );
  expect(said({})).toBe("Vienen de «Poemas». Se miró hace 3 h.");
  expect(said({ active: false })).toBe("«Poemas» está desactivada, así que no se buscan.");
  expect(said({ error: "extension.unreachable" })).toBe(
    "Vienen de «Poemas». No se puede llegar a ese sitio. Comprueba que la dirección es correcta y que funciona.",
  );
});
