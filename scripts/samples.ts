/**
 * Invented works to see the app with a full library. Only the development version loads them:
 * `pnpm dev` writes them in .data/samples and links them as if they were folders of an author.
 */
import { copyFile, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { root } from "./processes.ts";

/** What is used here of the answers of the app. */
type WorkData = { id: string; title: string; reading: object | null; chapters: { id: string }[] };
type ChapterData = { revision: number; document: { blocks: { id: string }[] } };

const samples = `${root}/.data/samples`;
const design = `${root}/design`;

type Sample = {
  slug: string;
  cover?: string;
  title: string;
  author: string;
  kind: string;
  status?: string;
  chapters: number;
  /** Chapters that arrive after the work was linked. */
  late?: number;
  /** Chapters read, and how far the next one is. */
  read?: [chapters: number, progress: number, daysAgo: number];
  synopsis: string;
  genres: string[];
  tags?: string[];
  paragraphs?: number;
  fields?: Record<string, string | number>;
  words: { hero: string; other: string; place: string; thing: string };
  media?: Record<number, string[]>;
  /** Told with pictures: in pages, or in a strip that goes down. */
  drawn?: "pages" | "strip";
};

const orsa = { hero: "Mirta", other: "Julián", place: "el faro", thing: "la llanura de sal" };

const works: Sample[] = [
  {
    slug: "las-mareas-de-orsa",
    cover: "orsa-tides.png",
    title: "Las mareas de Orsa",
    author: "Inés Valcárcel",
    kind: "novel",
    chapters: 24,
    read: [11, 0.46, 1],
    synopsis:
      "El faro se apaga cada noche a la misma hora. Mirta sabe que no es una avería: cuando la luz vuelve, el mar ha retrocedido un poco más y alguien ha caminado sobre la sal.",
    genres: ["Misterio", "Fantasía"],
    tags: ["faros", "mar", "isla"],
    paragraphs: 22,
    fields: { series: "La costa sin mar", seriesNumber: 1, year: 2026, ageRating: 12 },
    words: orsa,
    media: {
      2: ['![Mapa de la isla de Orsa](media/orsa-map.png "Mapa")'],
      3: ["![El faro bajo la lluvia](media/orsa-storm.png)"],
      7: ['![La luz da vueltas](media/luz.gif "La luz")'],
      9: ['![Una nota larga y grave](media/viento.wav "Viento sobre la sal")'],
      12: [
        ":::wide\n![La tormenta llega a la costa](media/orsa-storm.png)\n:::",
        '![Una nota larga y grave](media/viento.wav "La radio, primera noche")',
      ],
      15: ['![Mapa con las marcas de Julián](media/orsa-map.png "Mapa corregido")'],
      20: ['![Una nota larga y grave](media/viento.wav "La radio, última noche")'],
    },
  },
  {
    slug: "un-invierno-en-la-estacion-9",
    cover: "winter-station.png",
    title: "Un invierno en la estación 9",
    author: "Teo Brandariz",
    kind: "novel",
    status: "completed",
    chapters: 18,
    read: [18, 0, 25],
    synopsis:
      "Seis pasajeros esperan un tren que ya llegó. El jefe de estación apunta sus nombres cada mañana.",
    genres: ["Misterio"],
    tags: ["trenes", "nieve"],
    fields: { series: "La costa sin mar", seriesNumber: 2, year: 2027, ageRating: 12 },
    words: { hero: "Aurora", other: "el revisor", place: "la estación", thing: "el tren rojo" },
  },
  {
    slug: "la-heredera-del-invierno",
    cover: "winter-heiress.png",
    title: "La heredera del invierno",
    author: "Noa Ferrer",
    kind: "novel",
    chapters: 82,
    late: 2,
    read: [56, 0.53, 0.4],
    synopsis: "La última reina del hielo tiene una condición para rendirse: que alguien recuerde su nombre.",
    genres: ["Fantasía", "Romance"],
    tags: ["corte", "nieve"],
    paragraphs: 14,
    fields: { year: 2025, ageRating: 14 },
    words: { hero: "Ilse", other: "el embajador", place: "el palacio", thing: "la corona de escarcha" },
  },
  {
    slug: "nivel-cero",
    cover: "level-zero.png",
    title: "Nivel cero",
    author: "R. Quiroga",
    kind: "webtoon",
    chapters: 215,
    late: 1,
    read: [213, 0.66, 1.2],
    synopsis: "El tutorial se acabó hace diez años. Lucas es el único que no ha pasado de la primera puerta.",
    genres: ["Ciencia ficción", "Aventura"],
    tags: ["juego", "niveles"],
    drawn: "strip",
    words: { hero: "Lucas", other: "la voz del sistema", place: "la primera puerta", thing: "la llave azul" },
  },
  {
    slug: "el-jardin-de-los-relojes",
    cover: "clock-garden.png",
    title: "El jardín de los relojes",
    author: "Marta Olmeda",
    kind: "novel",
    chapters: 31,
    read: [26, 0.79, 2],
    synopsis: "En el jardín de la abuela cada reloj da la hora de una persona. Hoy se ha parado uno.",
    genres: ["Fantasía"],
    tags: ["familia", "tiempo"],
    fields: { year: 2024 },
    words: { hero: "Clara", other: "la abuela", place: "el jardín", thing: "el reloj parado" },
    media: {
      4: ['![Las agujas giran](media/luz.gif "La hora de Clara")'],
      11: ["![El sendero de los relojes](media/orsa-map.png)"],
    },
  },
  {
    slug: "regreso-al-piso-cero",
    cover: "floor-zero.png",
    title: "Regreso al piso cero",
    author: "J. Marín",
    kind: "light-novel",
    chapters: 141,
    late: 2,
    read: [136, 0.68, 7],
    synopsis: "Subió cien pisos para salir de la torre. Ahora tiene que bajarlos todos.",
    genres: ["Aventura", "Fantasía"],
    tags: ["torre", "niveles"],
    paragraphs: 7,
    words: { hero: "Darío", other: "la guía", place: "la torre", thing: "la marca del brazo" },
  },
  {
    slug: "la-luna-del-verdugo",
    cover: "executioner-moon.png",
    title: "La Luna del Verdugo",
    author: "Han Seo",
    kind: "webtoon",
    chapters: 212,
    late: 2,
    synopsis: "Cada luna roja, el verdugo elige a quién perdonar. Esta vez ha elegido a su maestro.",
    genres: ["Acción", "Drama"],
    drawn: "strip",
    fields: { ageRating: 18 },
    words: { hero: "Jin", other: "el maestro", place: "la montaña", thing: "la espada sin filo" },
  },
  {
    slug: "academia-de-las-cenizas",
    cover: "ash-academy.png",
    title: "Academia de las Cenizas",
    author: "Vera Sanz",
    kind: "light-novel",
    chapters: 151,
    late: 2,
    synopsis:
      "Para entrar en la academia hay que quemar algo que se quiera. Nadie pregunta qué se quemó después.",
    genres: ["Fantasía", "Romance"],
    tags: ["escuela", "magia"],
    paragraphs: 7,
    words: { hero: "Lena", other: "la directora", place: "la biblioteca quemada", thing: "la llama blanca" },
  },
  {
    slug: "kumo-y-el-ultimo-tren",
    cover: "kumo.png",
    title: "Kumo y el último tren",
    author: "H. Sato",
    kind: "manga",
    chapters: 50,
    late: 1,
    read: [11, 0.4, 16],
    synopsis: "Kumo no duerme desde que perdió el último tren. Una noche, el tren viene a buscarlo.",
    genres: ["Drama"],
    tags: ["trenes", "noche"],
    drawn: "pages",
    words: { hero: "Kumo", other: "la chica del andén", place: "el andén", thing: "el billete" },
  },
  {
    slug: "raiz-de-hierro",
    cover: "iron-root.png",
    title: "Raíz de hierro",
    author: "Wen Aiguo",
    kind: "comic",
    chapters: 383,
    late: 2,
    synopsis: "Un monje sin templo protege el último árbol que recuerda los nombres de los muertos.",
    genres: ["Aventura", "Acción"],
    drawn: "pages",
    words: { hero: "Bao", other: "el leñador", place: "el templo", thing: "la raíz" },
  },
  {
    slug: "carta-a-nadie",
    cover: "letter-to-no-one.png",
    title: "Carta a nadie",
    author: "Lucía Arnedo",
    kind: "short-story",
    status: "completed",
    chapters: 1,
    synopsis: "Un cartero jubilado recibe, cuarenta años tarde, la única carta que perdió.",
    genres: ["Drama"],
    tags: ["cartas"],
    paragraphs: 60,
    fields: { year: 2025 },
    words: { hero: "Amparo", other: "el cartero", place: "la oficina de correos", thing: "el sobre" },
    media: {
      1: [
        "![El sobre, con el sello del revés](media/orsa-map.png)",
        '![Una nota larga y grave](media/viento.wav "Amparo lee la carta")',
      ],
    },
  },
  {
    slug: "anden-sin-nombre",
    cover: "hero-moon.png",
    title: "Andén sin nombre",
    author: "Teo Brandariz",
    kind: "short-story",
    status: "completed",
    chapters: 1,
    synopsis: "Alguien borra cada noche el nombre de la estación.",
    genres: ["Terror"],
    paragraphs: 75,
    words: { hero: "Nilo", other: "el vigilante", place: "el andén", thing: "el cartel en blanco" },
  },
  {
    slug: "cronicas-del-rio-seco",
    title: "Crónicas del río seco",
    author: "Varios autores",
    kind: "novel",
    chapters: 900,
    read: [312, 0.2, 40],
    synopsis: "Novecientas noches a la orilla de un río que ya no está. Cada una la cuenta alguien distinto.",
    genres: ["Fantasía", "Aventura"],
    tags: ["saga"],
    paragraphs: 4,
    words: { hero: "Olmo", other: "la barquera", place: "la orilla", thing: "el agua que falta" },
  },
  {
    slug: "instrucciones-para-perderse",
    title: "Instrucciones para perderse",
    author: "Sol Ibarra",
    kind: "short-story",
    status: "completed",
    chapters: 3,
    synopsis: "Tres paseos por una ciudad que cambia de sitio.",
    genres: ["Humor"],
    paragraphs: 25,
    words: { hero: "la turista", other: "el taxista", place: "la plaza", thing: "el plano" },
  },
];

const openings = [
  "{Hero} contó hasta cuarenta antes de asomarse a {place}.",
  "Nadie en {place} quiso hablar de {thing}.",
  "{Other} llegó tarde, con las botas llenas de barro.",
  "La noche empezó igual que las otras, y eso fue lo que asustó a {hero}.",
  "«No mires todavía», dijo {other}.",
  "Había algo distinto en {place}, y {hero} tardó un rato en saber qué era.",
];
const middles = [
  "{Hero} guardó {thing} donde nadie la buscaría y volvió por el camino largo.",
  "—¿Desde cuándo lo sabes? —preguntó {other}.",
  "—Desde antes de venir —dijo {hero}—. Por eso vine.",
  "El viento cambió de lado y trajo un olor a madera mojada.",
  "{Other} se quedó junto a la puerta, sin entrar ni marcharse.",
  "Alguien había movido las sillas. Todas miraban hacia {place}.",
  "Durante un momento solo se oyó el agua. Después, ni eso.",
  "{Hero} repitió las palabras en voz baja, por si así pesaban menos.",
  "—Si es verdad, mañana no estará aquí —dijo {other}, señalando {thing}.",
  "No era miedo. {Hero} conocía el miedo, y aquello llegaba más despacio.",
  "En la pared quedaba la marca de un cuadro que nadie recordaba haber quitado.",
  "{Other} sonrió como se sonríe a quien ya ha perdido.",
  "Contaron los pasos: once hasta la escalera, doce a la vuelta.",
  "La lluvia dejó de sonar en el tejado, aunque seguía cayendo.",
  "{Hero} pensó en {thing} y supo que no era la primera vez que la veía.",
];
const endings = [
  "Cuando se hizo de día, {place} estaba donde siempre. {Hero}, no.",
  "Al otro lado, alguien llamó a la puerta con la misma contraseña.",
  "Y entonces {other} dijo su nombre, el de verdad.",
  "{Hero} cerró los ojos. {Thing} seguía allí.",
];
const titles = [
  "El inventario",
  "Lo que dejó la marea",
  "Una voz en la radio",
  "Agua dulce",
  "Las pisadas",
  "El segundo aviso",
  "Nadie en casa",
  "La puerta de atrás",
  "Doce pasos",
  "El trato",
  "Bajo la nieve",
  "La hora prestada",
  "Un nombre falso",
  "El camino largo",
  "Ceniza",
];

/** Always the same text for the same chapter, so nothing changes between two runs. */
function chapterText(work: Sample, number: number): string {
  let seed = number * 7919 + work.slug.length * 104_729;
  const pick = (options: readonly string[]) => {
    seed = (seed * 48_271 + 11) % 2_147_483_647;
    return options[seed % options.length]!;
  };
  const capital = (text: string) => text[0]!.toUpperCase() + text.slice(1);
  const fill = (text: string) =>
    text.replace(/\{(\w+)\}/g, (_, name: string) => {
      const word = work.words[name.toLowerCase() as keyof Sample["words"]];
      return /^[A-Z]/.test(name) ? capital(word) : word;
    });
  if (work.drawn) return `# ${pick(titles)}\n\n${drawnPages(work, number).join("\n\n")}\n`;
  const paragraphs = [fill(pick(openings))];
  for (let index = 0; index < (work.paragraphs ?? 12); index++) {
    paragraphs.push(fill([pick(middles), pick(middles), pick(middles)].slice(0, 1 + (seed % 3)).join(" ")));
  }
  paragraphs.push(fill(pick(endings)));
  for (const [index, media] of (work.media?.[number] ?? []).entries())
    paragraphs.splice(3 + index * 4, 0, media);
  return `# ${work.chapters === 1 ? work.title : pick(titles)}\n\n${paragraphs.join("\n\n")}\n`;
}

const PAGES = 18;
const drawings = {
  pages: ["cover.png", "kumo-page-1.png", "kumo-page-2.png", "orsa-storm.png"],
  strip: ["strip-1.webp", "strip-2.webp"],
};

/** The same few drawings over and over, with a double page and a page of text among them. */
function drawnPages({ title, drawn }: Sample, number: number): string[] {
  if (drawn === "strip") {
    return ["![](media/strip-1.webp)", "![](media/strip-2.webp)", "Continuará."];
  }
  const pages = Array.from({ length: PAGES }, (_, index) => `![](media/kumo-page-${1 + (index % 2)}.png)`);
  pages.splice(9, 0, "![La tormenta, a doble página](media/orsa-storm.png)");
  return [
    `![Portada del capítulo ${number}](media/cover.png)`,
    ...pages,
    `**${title}** vuelve la semana que viene. Gracias por leer.`,
  ];
}

const fileName = (number: number) => `${String(number).padStart(3, "0")}.md`;

async function writeOnce(path: string, content: () => string | Buffer | Promise<Buffer>) {
  if (await stat(path).catch(() => null)) return;
  await writeFile(path, await content());
}

/** Writes over what an earlier version left, but does not touch what says the same. */
async function writeChapter(path: string, text: string) {
  if ((await readFile(path, "utf8").catch(() => null)) !== text) await writeFile(path, text);
}

/** Folders of the sample works. Pictures and sounds are only made once. */
export async function writeSamples(): Promise<string[]> {
  for (const work of works) {
    const folder = join(samples, work.slug);
    await mkdir(join(folder, "media"), { recursive: true });
    if (work.cover) await copyFile(`${design}/covers/${work.cover}`, join(folder, "cover.png"));
    const used = Object.values(work.media ?? {}).join("\n");
    for (const picture of ["orsa-map.png", "orsa-storm.png", "kumo-platform.png"]) {
      if (used.includes(picture)) await copyFile(`${design}/art/${picture}`, join(folder, "media", picture));
    }
    for (const drawing of work.drawn ? drawings[work.drawn] : []) {
      const path = join(folder, "media", drawing);
      if (drawing.startsWith("strip")) await writeOnce(path, () => tallStrip(work, drawing));
      else
        await copyFile(
          drawing === "cover.png" ? `${design}/covers/${work.cover}` : `${design}/art/${drawing}`,
          path,
        );
    }
    if (used.includes("viento.wav")) await writeOnce(join(folder, "media/viento.wav"), windSound);
    if (used.includes("luz.gif")) await writeOnce(join(folder, "media/luz.gif"), turningLight);
    const { title, author, kind, status = "ongoing", synopsis, genres, tags = [], fields = {} } = work;
    // JSON is valid YAML, and it takes care of the quotes.
    const data = { title, authors: [author], kind, status, synopsis, genres, tags, ...fields };
    await writeFile(join(folder, "work.yaml"), JSON.stringify(data, null, 2));
    for (let number = 1; number <= work.chapters - (work.late ?? 0); number++) {
      await writeChapter(join(folder, fileName(number)), chapterText(work, number));
    }
  }
  return works.map(({ slug }) => join(samples, slug));
}

/** Once the works are in: the last chapters arrive and part of them gets read. */
export async function useSamples(api: string, account: { name: string; password: string }) {
  let cookie = "";
  const call = async (method: string, path: string, body?: object) => {
    const response = await fetch(`${api}${path}`, {
      method,
      headers: { cookie, ...(body && { "content-type": "application/json" }) },
      ...(body && { body: JSON.stringify(body) }),
    });
    cookie ||= response.headers.get("set-cookie")?.split(";")[0] ?? "";
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status}`);
    return response.status === 204 ? undefined : response.json();
  };
  await call("POST", "/session", account);
  for (const work of works) {
    for (let number = work.chapters - (work.late ?? 0) + 1; number <= work.chapters; number++) {
      await writeChapter(join(samples, work.slug, fileName(number)), chapterText(work, number));
    }
  }
  await call("POST", "/library/refresh");
  const library = (await call("GET", "/works")) as WorkData[];
  const ids = new Map(library.map((work) => [work.title, work.id]));
  for (const { title, read } of works) {
    const id = ids.get(title);
    if (!id || !read) continue;
    const { chapters, reading } = (await call("GET", `/works/${id}`)) as WorkData;
    if (reading) continue;
    const [count, progress, daysAgo] = read;
    const chapterIds = chapters.slice(0, count).map((chapter) => chapter.id);
    await call("PUT", `/works/${id}/chapters/read`, { chapterIds, finished: true });
    const current = chapters[Math.min(count, chapters.length - 1)]!;
    const { revision, document } = (await call("GET", `/chapters/${current.id}`)) as ChapterData;
    const place = Math.min(document.blocks.length - 1, Math.floor((progress || 1) * document.blocks.length));
    await call("PUT", `/chapters/${current.id}/position`, {
      locator: {
        chapterId: current.id,
        contentRevision: revision,
        target: { type: "block", blockId: document.blocks[place]!.id, charOffset: 0 },
        chapterProgress: progress || 1,
      },
      readAt: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
      finished: progress === 0,
    });
  }
  await addLists(call, ids);
  await call("DELETE", "/session");
}

async function addLists(
  call: (method: string, path: string, body?: object) => Promise<unknown>,
  ids: Map<string, string>,
) {
  const lists = (await call("GET", "/lists")) as unknown[];
  if (lists.length > 0) return;
  const add = async (name: string, rules: object | null, titlesOfWorks: string[] = []) => {
    const id = crypto.randomUUID();
    await call("PUT", `/lists/${id}`, { name, rules });
    const workIds = titlesOfWorks.flatMap((title) => ids.get(title) ?? []);
    if (!rules) await call("PUT", `/lists/${id}/works`, { workIds });
  };
  await add("Para esta noche", null, [
    "La heredera del invierno",
    "Carta a nadie",
    "Un invierno en la estación 9",
    "El jardín de los relojes",
    "Kumo y el último tren",
    "Andén sin nombre",
  ]);
  await add("Con audio", { media: ["audios"] });
  await add("Relatos cortos", { kinds: ["short-story"] });
}

/** Six seconds of filtered noise that rises and falls. */
function windSound(): Buffer {
  const rate = 11_025;
  const samplesCount = rate * 6;
  const sound = Buffer.alloc(44 + samplesCount * 2);
  sound.write("RIFF", 0);
  sound.writeUInt32LE(36 + samplesCount * 2, 4);
  sound.write("WAVEfmt ", 8);
  sound.writeUInt32LE(16, 16);
  sound.writeUInt16LE(1, 20);
  sound.writeUInt16LE(1, 22);
  sound.writeUInt32LE(rate, 24);
  sound.writeUInt32LE(rate * 2, 28);
  sound.writeUInt16LE(2, 32);
  sound.writeUInt16LE(16, 34);
  sound.write("data", 36);
  sound.writeUInt32LE(samplesCount * 2, 40);
  let level = 0;
  for (let index = 0; index < samplesCount; index++) {
    level += (Math.random() * 2 - 1 - level) * 0.04;
    const swell = Math.sin((index / samplesCount) * Math.PI) ** 2;
    sound.writeInt16LE(Math.round(level * swell * 30_000), 44 + index * 2);
  }
  return sound;
}

/** A picture some eight screens tall, as webtoons come. */
async function tallStrip(work: Sample, name: string): Promise<Buffer> {
  const sharp = createRequire(`${root}/apps/server/package.json`)("sharp");
  const [width, height] = [800, 9000];
  const lines = name === "strip-1.webp" ? openings : endings;
  const places = lines.slice(0, 4).map((line, index) => ({ line, top: 1500 + index * 2100 }));
  const bubbles = places.map(({ line, top }, index) => {
    const text = line
      .replace(/\{(\w+)\}/g, (_, key: string) => work.words[key.toLowerCase() as keyof Sample["words"]])
      .match(/.{1,26}(?:\s|$)/g)!
      .map((part, row) => `<tspan x="${index % 2 ? 520 : 280}" dy="${row ? 36 : 0}">${part}</tspan>`);
    return `<ellipse cx="${index % 2 ? 520 : 280}" cy="${top}" rx="250" ry="110" fill="#fff"/>
      <text y="${top - 18 * (text.length - 1) + 8}" font-family="sans-serif" font-size="28" text-anchor="middle">${text.join("")}</text>`;
  });
  const sky = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#101820"/><stop offset=".5" stop-color="#5a1a24"/>
    <stop offset="1" stop-color="#0e3440"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#sky)"/></svg>`;
  const over = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${bubbles.join("")}</svg>`;
  const cover = await sharp(`${design}/covers/${work.cover}`).resize({ width }).toBuffer();
  const storm = await sharp(`${design}/art/orsa-storm.png`).resize({ width }).toBuffer();
  const pictures = [0, 1, 2, 3].map((index) => ({
    input: index % 2 ? storm : cover,
    left: 0,
    top: 200 + index * 2200,
  }));
  return sharp(Buffer.from(sky))
    .composite([...pictures, { input: Buffer.from(over), left: 0, top: 0 }])
    .webp({ quality: 80 })
    .toBuffer();
}

/** A light that goes round, as an animation of twelve pictures. */
async function turningLight(): Promise<Buffer> {
  const sharp = createRequire(`${root}/apps/server/package.json`)("sharp");
  const [width, height, frames] = [480, 270, 12];
  const pictures = await Promise.all(
    Array.from({ length: frames }, (_, index) => {
      const angle = (index / frames) * 360;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
        <rect width="100%" height="100%" fill="#0e3440"/>
        <g transform="rotate(${angle} 240 135)"><path d="M240 135 L560 60 L560 210 Z" fill="#ffe9b8" opacity=".55"/></g>
        <circle cx="240" cy="135" r="26" fill="#ffd98a"/></svg>`;
      return sharp(Buffer.from(svg)).png().toBuffer();
    }),
  );
  return sharp(pictures, { join: { animated: true } })
    .gif({ delay: Array.from({ length: frames }, () => 110), loop: 0 })
    .toBuffer();
}
