// @ts-check

/** @type {Manifest} */
export const manifest = {
  id: "official.webdav",
  name: "Carpeta WebDAV",
  version: "1.0.0",
  api: 1,
  language: "es",
  description: "Archivos de una nube propia o de un disco de red, como Nextcloud o un NAS.",
  settings: [
    {
      type: "address",
      key: "address",
      label: "Dirección de la carpeta",
      help: "En Nextcloud está en Archivos, Ajustes, WebDAV.",
      required: true,
    },
    { type: "text", key: "user", label: "Usuario" },
    {
      type: "password",
      key: "password",
      label: "Contraseña",
      help: "Mejor una contraseña de aplicación, que se puede quitar sin cambiar la tuya.",
    },
  ],
  translations: {
    en: {
      name: "WebDAV folder",
      description: "Files from your own cloud or from a network disk, like Nextcloud or a NAS.",
      settings: {
        address: {
          label: "Address of the folder",
          help: "In Nextcloud it is in Files, Files settings, WebDAV.",
        },
        user: { label: "User" },
        password: {
          label: "Password",
          help: "Better an app password, that can be taken away without changing yours.",
        },
      },
    },
  },
};

const READABLE = /\.(?:epub|cbz|pdf|docx|zip|md|markdown|txt|html?)$/i;
const QUESTION = `<?xml version="1.0"?><propfind xmlns="DAV:"><prop><resourcetype/><getcontentlength/></prop></propfind>`;

/** @param {{ url: string }} _ @param {Settings} settings */
export const getAccess = (_, { user, password }) => (user ? { auth: { user, password } } : {});

/** @param {{ path: string | null }} asked @param {Settings} settings @returns {Promise<Page>} */
export async function browse({ path }, settings) {
  const items = await list(path ?? folder(settings.address), settings);
  return {
    sections: items.filter(({ isFolder }) => isFolder).map(({ url, name }) => ({ id: url, title: name })),
    works: items
      .filter(({ isFolder, name }) => !isFolder && READABLE.test(name))
      .map(({ url, name }) => ({ id: url, title: titleOf(name), text: endingOf(name).toUpperCase() })),
  };
}

/** @param {{ work: string }} asked @param {Settings} settings @returns {Promise<Work>} */
export async function getWork({ work }, settings) {
  const [item] = await list(work, settings, "0");
  if (!item) throw new Error("It is no longer in the folder");
  return {
    id: work,
    title: titleOf(item.name),
    text: endingOf(item.name).toUpperCase(),
    files: [{ url: work, name: item.name, size: item.size }],
  };
}

/**
 * What there is in a folder, or the data of a file with a depth of 0.
 * @param {string} url @param {Settings} settings
 */
async function list(url, { user, password }, depth = "1") {
  const answer = await fetch(url, {
    method: "PROPFIND",
    headers: { depth, "content-type": "application/xml" },
    body: QUESTION,
    ...(user && { auth: { user, password } }),
  });
  if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
  const found = parseXml(await answer.text());
  if (find(found, "multistatus").length === 0) throw new Error("It is not a WebDAV folder");
  return (
    find(found, "response")
      .map((response) => {
        const address = resolveUrl(textOf(find(response, "href")[0]), answer.url);
        const isFolder = find(response, "collection").length > 0;
        return {
          url: isFolder ? folder(address) : address,
          name: decoded(address.split("/").filter(Boolean).at(-1) ?? ""),
          size: Number(textOf(find(response, "getcontentlength")[0])) || null,
          isFolder,
        };
      })
      // The first one is the folder itself.
      .filter((item) => depth === "0" || item.url !== folder(answer.url))
      .filter(({ name }) => !name.startsWith("."))
      .sort((one, other) => (orderOf(one.name) < orderOf(other.name) ? -1 : 1))
  );
}

/** So that volume 2 goes before volume 10, and É with E. @param {string} name */
const orderOf = (name) =>
  name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\d+/g, (digits) => digits.padStart(12, "0"));
/** @param {string} text */
const decoded = (text) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};
/** @param {string} url */
const folder = (url) => (url.endsWith("/") ? url : `${url}/`);
/** @param {string} name */
const titleOf = (name) => name.replace(/\.[a-z0-9]+$/i, "").replaceAll("_", " ");
/** @param {string} name */
const endingOf = (name) => name.split(".").at(-1) ?? "";
