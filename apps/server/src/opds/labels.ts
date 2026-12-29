/** What the other programs show. They do not know the texts of the web app, so they are here. */
const labels = {
  es: {
    all: "Todas",
    recent: "Lo último añadido",
    reading: "Leyendo",
    search: "Buscar",
    results: "Resultados",
  },
  en: { all: "All", recent: "Recently added", reading: "Reading", search: "Search", results: "Results" },
};
export type Labels = (typeof labels)["es"];

/** By the first language of the ones that it accepts that is known. */
export function labelsFor(accepted = ""): Labels {
  const wanted = accepted.split(",").map((part) => part.trim().slice(0, 2).toLowerCase());
  const known = wanted.find((language) => language in labels) as keyof typeof labels | undefined;
  return labels[known ?? "es"];
}
