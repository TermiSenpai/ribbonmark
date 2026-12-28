/** The few words that a book needs and its author did not write, in the language of the book. */
type Labels = { chapter: string; contents: string; notes: string; cover: string };

const labels: Record<string, Labels> = {
  es: { chapter: "Capítulo", contents: "Índice", notes: "Notas", cover: "Portada" },
  en: { chapter: "Chapter", contents: "Contents", notes: "Notes", cover: "Cover" },
  fr: { chapter: "Chapitre", contents: "Table des matières", notes: "Notes", cover: "Couverture" },
  pt: { chapter: "Capítulo", contents: "Índice", notes: "Notas", cover: "Capa" },
  it: { chapter: "Capitolo", contents: "Indice", notes: "Note", cover: "Copertina" },
  de: { chapter: "Kapitel", contents: "Inhalt", notes: "Anmerkungen", cover: "Umschlag" },
  ca: { chapter: "Capítol", contents: "Índex", notes: "Notes", cover: "Portada" },
};

export const labelsFor = (language: string): Labels =>
  labels[language.toLowerCase().split("-")[0]!] ?? labels.en!;
