// @ts-check
/**
 * A complete extension to start another one from. It brings some poems by Gustavo Adolfo Bécquer (1836-1870),
 * which belong to everybody, and carries them inside so that it works without connection.
 *
 * Copy it, change its `id`, and follow docs/en/extensions.md. A real one would ask for its pages with `fetch`.
 */

/** @type {Manifest} */
export const manifest = {
  id: "official.template",
  name: "Poemas de muestra",
  version: "1.0.0",
  api: 1,
  /** The one of its name, its description and its settings. It can have others, under `translations`. */
  language: "es",
  description: "Unas rimas de Bécquer, para probar los catálogos y como modelo para escribir una extensión.",
  // It goes nowhere. One that does says here where to: ["poems.example.org"].
  hosts: [],
  settings: [
    {
      type: "choice",
      key: "order",
      label: "Orden de las rimas",
      options: [
        { value: "book", label: "El del libro" },
        { value: "short", label: "Las más breves primero" },
      ],
    },
  ],
  translations: {
    en: {
      name: "Sample poems",
      description: "Some poems by Bécquer, in Spanish, to try the catalogs and to write an extension from.",
      settings: {
        order: {
          label: "Order of the poems",
          options: { book: "As in the book", short: "The shortest first" },
        },
      },
    },
  },
};

const WORK = {
  id: "rimas",
  title: "Rimas",
  authors: ["Gustavo Adolfo Bécquer"],
  text: "5 rimas",
};

const POEMS = [
  {
    id: "7",
    title: "Rima VII",
    text: `Del salón en el ángulo oscuro,
de su dueña tal vez olvidada,
silenciosa y cubierta de polvo,
veíase el arpa.

¡Cuánta nota dormía en sus cuerdas,
como el pájaro duerme en las ramas,
esperando la mano de nieve
que sabe arrancarlas!

¡Ay!, pensé; ¡cuántas veces el genio
así duerme en el fondo del alma,
y una voz como Lázaro espera
que le diga «Levántate y anda»!`,
  },
  {
    id: "21",
    title: "Rima XXI",
    text: `¿Qué es poesía?, dices mientras clavas
en mi pupila tu pupila azul.
¿Qué es poesía? ¿Y tú me lo preguntas?
Poesía... eres tú.`,
  },
  {
    id: "23",
    title: "Rima XXIII",
    text: `Por una mirada, un mundo;
por una sonrisa, un cielo;
por un beso... ¡yo no sé
qué te diera por un beso!`,
  },
  {
    id: "38",
    title: "Rima XXXVIII",
    text: `Los suspiros son aire y van al aire.
Las lágrimas son agua y van al mar.
Dime, mujer, cuando el amor se olvida,
¿sabes tú adónde va?`,
  },
  {
    id: "53",
    title: "Rima LIII",
    text: `Volverán las oscuras golondrinas
en tu balcón sus nidos a colgar,
y otra vez con el ala a sus cristales
jugando llamarán.

Pero aquellas que el vuelo refrenaban
tu hermosura y mi dicha a contemplar,
aquellas que aprendieron nuestros nombres...
¡esas... no volverán!

Volverán las tupidas madreselvas
de tu jardín las tapias a escalar,
y otra vez a la tarde aún más hermosas
sus flores se abrirán.

Pero aquellas, cuajadas de rocío
cuyas gotas mirábamos temblar
y caer como lágrimas del día...
¡esas... no volverán!

Volverán del amor en tus oídos
las palabras ardientes a sonar;
tu corazón de su profundo sueño
tal vez despertará.

Pero mudo y absorto y de rodillas
como se adora a Dios ante su altar,
como yo te he querido...; desengáñate,
¡así... no te querrán!`,
  },
];

/** What is seen on opening the catalog. A big one would have sections, and a `next` to go on. */
export function browse() {
  return { works: [WORK] };
}

/** @param {{ text: string }} asked */
export function search({ text }) {
  const wanted = text.toLowerCase();
  const isFound = `${WORK.title} ${WORK.authors[0]}`.toLowerCase().includes(wanted);
  return { works: isFound ? [WORK] : [] };
}

/** @returns {Work} */
export function getWork() {
  return {
    ...WORK,
    synopsis: "Cinco de las rimas que los amigos de Bécquer publicaron en 1871, un año después de su muerte.",
    language: "es",
    kind: "short-story",
    status: "completed",
    tags: ["Poesía", "Romanticismo"],
  };
}

/** In the order in which they are read. @param {unknown} _ @param {Settings} settings */
export function listChapters(_, { order }) {
  const poems = [...POEMS];
  if (order === "short") poems.sort((one, other) => one.text.length - other.text.length);
  return poems.map(({ id, title }) => ({ id, title }));
}

/** @param {{ chapter: string }} asked @returns {Chapter} */
export function getChapter({ chapter }) {
  const poem = POEMS.find(({ id }) => id === chapter);
  if (!poem) throw new Error(`There is no poem ${chapter}`);
  const verses = poem.text.split("\n\n").map((stanza) => `<p>${stanza.replaceAll("\n", "<br>")}</p>`);
  return { html: verses.join("") };
}
