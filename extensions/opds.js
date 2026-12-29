// @ts-check

/** @type {Manifest} */
export const manifest = {
  id: "official.opds",
  name: "Catálogo OPDS",
  version: "1.0.0",
  api: 1,
  language: "es",
  description: "Obras de otro servidor o de una biblioteca pública que publique su catálogo en OPDS.",
  settings: [
    {
      type: "address",
      key: "address",
      label: "Dirección del catálogo",
      help: "La da el otro programa, y suele acabar en /opds.",
      required: true,
    },
    { type: "text", key: "user", label: "Usuario", help: "Solo si el catálogo lo pide." },
    { type: "password", key: "password", label: "Contraseña o clave" },
  ],
  translations: {
    en: {
      name: "OPDS catalog",
      description: "Works from another server, or from a public library that publishes its catalog in OPDS.",
      settings: {
        address: {
          label: "Address of the catalog",
          help: "The other program gives it, and it usually ends in /opds.",
        },
        user: { label: "User", help: "Only if the catalog asks for it." },
        password: { label: "Password or key" },
      },
    },
  },
};

const ACQUISITION = "http://opds-spec.org/acquisition";
/** The ones that the app can read, with their ending. */
const FORMATS = [
  { type: /epub/, ending: "epub" },
  { type: /comicbook\+zip|x-cbz/, ending: "cbz" },
  { type: /pdf/, ending: "pdf" },
  { type: /wordprocessingml/, ending: "docx" },
  { type: /^text\/plain/, ending: "txt" },
  { type: /^application\/zip/, ending: "zip" },
];

/** @param {{ url: string }} _ @param {Settings} settings */
export const getAccess = (_, { user, password }) => (user ? { auth: { user, password } } : {});

/** @param {{ path: string | null, next: string | null }} asked @param {Settings} settings */
export async function browse({ path, next }, settings) {
  return pageOf(await read(next ?? path ?? settings.address, settings));
}

/** @param {{ text: string, next: string | null }} asked @param {Settings} settings @returns {Promise<Page>} */
export async function search({ text, next }, settings) {
  if (next) return pageOf(await read(next, settings));
  const { feed, url } = await read(settings.address, settings);
  const link = linksOf(find(feed, "feed")[0], url).find(({ rel }) => rel === "search");
  if (!link) return {};
  let template = link.address;
  if (!link.type.includes("atom")) {
    const { feed: description, url: base } = await read(resolveUrl(link.address, url), settings);
    const own = find(description, "Url").find(({ attributes }) => /atom/.test(attributes.type ?? ""));
    if (!own) return {};
    template = resolveTemplate(own.attributes.template ?? "", base);
  }
  const address = template
    .replace(/\{searchTerms\??\}/g, encodeURIComponent(text))
    // The rest of what can be asked for, like the author, stays empty.
    .replace(/\{[^}]*\}/g, "");
  return pageOf(await read(resolveUrl(address, url), settings));
}

/** @param {{ work: string }} asked @param {Settings} settings @returns {Promise<Work>} */
export async function getWork({ work }, settings) {
  const { page, id } = JSON.parse(work);
  const { feed, url } = await read(page, settings);
  const entry = entriesOf(feed).find((one) => idOf(one) === id);
  if (!entry) throw new Error("It is no longer in the catalog");
  const child = (/** @type {string} */ name) => childrenOf(entry, name)[0];
  const card = cardOf(entry, url, page);
  return {
    ...card,
    synopsis: plain(textOf(child("content")) || textOf(child("summary"))),
    language: textOf(child("language")) || null,
    tags: childrenOf(entry, "category").flatMap(
      ({ attributes }) => attributes.label ?? attributes.term ?? [],
    ),
    files: filesOf(entry, url).map(({ address, ending, size }) => ({
      url: address,
      name: `${card.title}.${ending}`,
      size,
    })),
  };
}

/** @param {string} address @param {Settings} settings */
async function read(address, { user, password }) {
  const page = await fetch(address, {
    headers: { accept: "application/atom+xml, application/xml;q=0.9, */*;q=0.5" },
    ...(user && { auth: { user, password } }),
  });
  if (!page.ok) throw new Error(`HTTP ${page.status}`);
  return { feed: parseXml(await page.text()), url: page.url };
}

/** @param {{ feed: TreeNode, url: string }} read @returns {Page} */
function pageOf({ feed, url }) {
  if (find(feed, "feed").length === 0) throw new Error("It is not a catalog");
  const entries = entriesOf(feed);
  const isWork = (/** @type {TreeNode} */ entry) =>
    linksOf(entry, url).some(({ rel }) => rel.startsWith(ACQUISITION));
  const next = linksOf(find(feed, "feed")[0], url).find(({ rel }) => rel === "next");
  return {
    sections: entries
      .filter((entry) => !isWork(entry))
      .flatMap((entry) => {
        const link = linksOf(entry, url).find(({ type }) => type.includes("atom")) ?? linksOf(entry, url)[0];
        const title = textOf(childrenOf(entry, "title")[0]);
        if (!link || !title) return [];
        const text = textOf(childrenOf(entry, "content")[0]) || textOf(childrenOf(entry, "summary")[0]);
        return [{ id: link.address, title, text: plain(text).slice(0, 200) }];
      }),
    works: entries.filter(isWork).map((entry) => cardOf(entry, url, url)),
    next: next?.address ?? null,
  };
}

/** @param {TreeNode} entry @param {string} url @param {string} page @returns {Card} */
function cardOf(entry, url, page) {
  const links = linksOf(entry, url);
  const pictures = links.filter(({ rel }) =>
    /opds-spec\.org\/(?:image|cover)|x-stanza-cover-image/.test(rel),
  );
  const cover = pictures.find(({ rel }) => !/thumbnail/.test(rel)) ?? pictures[0];
  return {
    id: JSON.stringify({ page, id: idOf(entry) }),
    title: textOf(childrenOf(entry, "title")[0]) || "—",
    authors: childrenOf(entry, "author")
      .map((author) => textOf(childrenOf(author, "name")[0]))
      .filter(Boolean),
    cover: cover?.address ?? null,
    text: [...new Set(filesOf(entry, url).map(({ ending }) => ending.toUpperCase()))].join(", "),
  };
}

/** What can be read here, without what has to be bought or borrowed. @param {TreeNode} entry @param {string} url */
function filesOf(entry, url) {
  return linksOf(entry, url)
    .filter(({ rel }) => rel === ACQUISITION || rel === `${ACQUISITION}/open-access`)
    .flatMap(({ address, type, length }) => {
      const format = FORMATS.find((one) => one.type.test(type));
      return format ? [{ address, ending: format.ending, size: Number(length) || null }] : [];
    });
}

/** @param {TreeNode} feed */
const entriesOf = (feed) => find(feed, "entry");
/** @param {TreeNode} entry */
const idOf = (entry) => textOf(childrenOf(entry, "id")[0]) || textOf(childrenOf(entry, "title")[0]);

/** Only the ones that are right inside. @param {TreeNode | undefined} node @param {string} name */
const childrenOf = (node, name) =>
  (node?.children ?? []).flatMap((child) =>
    typeof child !== "string" && child.name === name ? [child] : [],
  );

/** @param {TreeNode | undefined} node @param {string} url */
const linksOf = (node, url) =>
  childrenOf(node, "link").map(({ attributes: { rel = "", href = "", type = "", length = "" } }) => ({
    rel,
    type,
    length,
    address: rel === "search" ? resolveTemplate(href, url) : resolveUrl(href, url),
  }));

/** The braces are not part of an address, and completing it would change them. @param {string} template @param {string} base */
const resolveTemplate = (template, base) =>
  resolveUrl(template.replaceAll("{", "%7B").replaceAll("}", "%7D"), base)
    .replaceAll("%7B", "{")
    .replaceAll("%7D", "}");

/** Many put a page inside the text. @param {string} text */
const plain = (text) => (/<\w+[^>]*>/.test(text) ? textOf(parseHtml(text)) : text);
